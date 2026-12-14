"""Recipe Vault: same-origin, deterministic recipe extraction; no external AI or relay."""
import http.client
import ipaddress
import json
import os
import re
import socket
import ssl
import threading
import time
from collections import defaultdict, deque
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urljoin, urlsplit

from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parent.parent
MAX_HTML = 4 * 1024 * 1024
TLS = ssl.create_default_context()


class RecipeError(Exception):
    pass


def public_url(url):
    try:
        p = urlsplit(url)
        if p.scheme != 'https' or not p.hostname or p.username or p.password or p.port not in (None, 443):
            raise ValueError()
        host = p.hostname.encode('idna').decode('ascii')
        if len(url) > 4096 or not re.fullmatch(r'[A-Za-z0-9.-]+', host) or '.' not in host:
            raise ValueError()
        return p, host
    except (ValueError, UnicodeError, TypeError):
        raise RecipeError('Use a public HTTPS recipe page URL.')


def public_ip(address):
    ip = ipaddress.ip_address(address.split('%')[0])
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped:
        ip = ip.ipv4_mapped
    return ip.is_global and not (ip.is_multicast or ip.is_reserved or ip.is_loopback or ip.is_link_local)


class PinnedHTTPS(http.client.HTTPSConnection):
    def __init__(self, host, address, timeout):
        super().__init__(host, 443, timeout=timeout, context=TLS)
        self.address = address

    def connect(self):
        raw = socket.create_connection((self.address, 443), self.timeout)
        try:
            self.sock = self._context.wrap_socket(raw, server_hostname=self.host)
        except BaseException:
            raw.close()
            raise


def retrieve(url):
    deadline = time.monotonic() + 20
    for _ in range(5):
        p, host = public_url(url)
        try:
            ips = list(dict.fromkeys(a[4][0] for a in socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)))
            if not ips or not all(public_ip(a) for a in ips):
                raise RecipeError('This address is not a public website.')
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise RecipeError('Website request timed out.')
            conn = PinnedHTTPS(host, ips[0], min(8, remaining))
            try:
                path = p.path or '/'
                if p.query:
                    path += '?' + p.query
                conn.request('GET', path, headers={'User-Agent': 'RecipeVault/2.0 (recipe card reader)', 'Accept': 'text/html,application/xhtml+xml', 'Accept-Encoding': 'identity'})
                response = conn.getresponse()
                if response.status in (301, 302, 303, 307, 308):
                    location = response.getheader('Location')
                    if not location:
                        raise RecipeError('Website redirected without a destination.')
                    url = urljoin(url, location)
                    continue
                if response.status != 200:
                    raise RecipeError(f'Website returned HTTP {response.status}. Paste the recipe card instead.')
                content_type = response.getheader('Content-Type', '').lower()
                if not ('text/html' in content_type or 'application/xhtml+xml' in content_type):
                    raise RecipeError('The URL did not return an HTML recipe page.')
                if response.getheader('Content-Encoding', 'identity').lower() != 'identity':
                    raise RecipeError('Website returned an unsupported compressed response.')
                size = response.getheader('Content-Length')
                if size and size.isdigit() and int(size) > MAX_HTML:
                    raise RecipeError('Website page is too large.')
                parts, total = [], 0
                while True:
                    remaining = deadline - time.monotonic()
                    if remaining <= 0:
                        raise RecipeError('Website request timed out.')
                    if conn.sock:
                        conn.sock.settimeout(min(8, remaining))
                    chunk = response.read1(min(65536, MAX_HTML + 1 - total))
                    if not chunk:
                        break
                    total += len(chunk)
                    if total > MAX_HTML:
                        raise RecipeError('Website page is too large.')
                    parts.append(chunk)
                return b''.join(parts), url
            finally:
                conn.close()
        except RecipeError:
            raise
        except (OSError, http.client.HTTPException, ValueError):
            raise RecipeError('Could not connect to the recipe website.')
    raise RecipeError('Website redirected too many times.')


def clean(value):
    if not isinstance(value, str):
        return ''
    return ' '.join(BeautifulSoup(value, 'html.parser').get_text(' ', strip=True).split())


def duration(value):
    m = re.fullmatch(r'PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?', str(value or ''), re.I)
    if m:
        return int(m[1] or 0) * 60 + int(m[2] or 0) + (1 if int(m[3] or 0) >= 30 else 0)
    return 0


def number(value):
    if isinstance(value, list):
        value = value[0] if value else ''
    m = re.search(r'\d+(?:\.\d+)?', str(value or ''))
    return float(m.group()) if m else None


def image_url(value, source):
    if isinstance(value, list):
        value = value[0] if value else ''
    if isinstance(value, dict):
        value = value.get('url') or value.get('contentUrl')
    if not isinstance(value, str) or not value.strip():
        return ''
    try:
        url = urljoin(source, value)
        public_url(url)
        return url
    except RecipeError:
        return ''


def schema_recipes(node):
    if isinstance(node, list):
        for child in node:
            yield from schema_recipes(child)
    elif isinstance(node, dict):
        types = node.get('@type', [])
        if isinstance(types, str):
            types = [types]
        if isinstance(types, list) and any(str(t).rsplit('/', 1)[-1] == 'Recipe' for t in types):
            yield node
        for key in ('@graph', 'mainEntity', 'itemListElement', 'item'):
            if key in node:
                yield from schema_recipes(node[key])


def instructions(value):
    if isinstance(value, list):
        return [line for item in value for line in instructions(item)]
    if isinstance(value, dict):
        if 'itemListElement' in value:
            return instructions(value['itemListElement'])
        return instructions(value.get('text', ''))
    if isinstance(value, str):
        soup = BeautifulSoup(value, 'html.parser')
        for tag in soup.select('script, style'):
            tag.decompose()
        items = soup.select('li')
        if items:
            return [clean(i.get_text(' ', strip=True)) for i in items if not i.select_one('li')]
        return [clean(line) for line in re.split(r'\r?\n|<br\s*/?>', value, flags=re.I) if clean(line)]
    return []


def valid(data):
    return bool(data['title'] and 0 < len(data['ingredients']) <= 150 and 0 < len(data['steps']) <= 150 and all(0 < len(x) <= 400 for x in data['ingredients']) and all(0 < len(x) <= 5000 for x in data['steps']))


def extract(html, source):
    soup = BeautifulSoup(html, 'html.parser')
    found = []
    for script in soup.select('script[type="application/ld+json"]'):
        try:
            nodes = list(schema_recipes(json.loads(script.string or script.get_text())))
        except (ValueError, TypeError, RecursionError):
            continue
        for r in nodes:
            raw_ingredients = r.get('recipeIngredient', [])
            if not isinstance(raw_ingredients, list):
                continue
            data = {'title': clean(r.get('name')), 'servings': number(r.get('recipeYield')), 'prep': duration(r.get('prepTime')), 'cook': duration(r.get('cookTime')), 'ingredients': [clean(x) for x in raw_ingredients if clean(x)], 'steps': [x for x in instructions(r.get('recipeInstructions')) if x], 'imageUrl': image_url(r.get('image'), source), 'notes': '', 'tags': [], 'sourceUrl': source, 'method': 'structured recipe data'}
            if valid(data) and not any(x['title'] == data['title'] and x['ingredients'] == data['ingredients'] and x['steps'] == data['steps'] for x in found):
                found.append(data)
    if len(found) == 1:
        return found[0]
    if len(found) > 1:
        raise RecipeError('More than one recipe found. Open the individual recipe page.')
    selectors = [('.wprm-recipe-container', '.wprm-recipe-name', '.wprm-recipe-ingredient', '.wprm-recipe-instruction-text'), ('.tasty-recipes', '.tasty-recipes-title', '.tasty-recipes-ingredients li', '.tasty-recipes-instructions li'), ('.mv-recipe-card', '.mv-create-title', '.mv-create-ingredients li', '.mv-create-instructions li')]
    for root, title, ing, step in selectors:
        for card in soup.select(root):
            def read(sel):
                return [clean(x.get_text(' ', strip=True)) for x in card.select(sel) if not x.select_one(sel) and x.get_text(strip=True)]
            title_text = read(title)
            cover = card.select_one('.wprm-recipe-image img, .tasty-recipes-image img, .mv-create-image img')
            serving = read('.wprm-recipe-servings, .tasty-recipes-yield, .mv-create-yield')
            prep = read('.wprm-recipe-prep_time-container, .tasty-recipes-prep-time, .mv-create-prep-time')
            cook = read('.wprm-recipe-cook_time-container, .tasty-recipes-cook-time, .mv-create-cook-time')
            def minutes(lines):
                t = ' '.join(lines)
                h = re.search(r'(\d+)\s*h(?:our)?s?\b', t, re.I)
                m = re.search(r'(\d+)\s*m(?:in(?:ute)?s?)?\b', t, re.I)
                return (int(h[1])*60 if h else 0) + (int(m[1]) if m else 0)
            data = {'title': title_text[0] if title_text else '', 'ingredients': read(ing), 'steps': read(step), 'servings': number(serving[0]) if serving else None, 'prep': minutes(prep), 'cook': minutes(cook), 'notes': ' '.join(read('.wprm-recipe-notes, .tasty-recipes-notes')), 'tags': [], 'imageUrl': image_url(cover.get('src'), source) if cover else '', 'sourceUrl': source, 'method': 'recipe card'}
            if valid(data):
                found.append(data)
        if len(found) == 1:
            return found[0]
        if len(found) > 1:
            raise RecipeError('More than one recipe card found. Open an individual recipe page.')
    raise RecipeError('No complete structured recipe card found. Paste only the ingredients and directions instead.')


LOCK = threading.Lock()
RECENT = defaultdict(deque)
SLOTS = threading.BoundedSemaphore(8)


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def send_json(self, status, data):
        body = json.dumps(data, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == '/healthz':
            return self.send_json(200, {'ok': True})
        if path not in ('/', '/index.html', '/manifest.json', '/sw.js', '/icon-192.png', '/icon-512.png', '/styles.css') and not re.fullmatch(r'/(?:js|assets)/[A-Za-z0-9_.-]+\.(?:js|jpg|jpeg|png|webp)', path):
            return self.send_error(404)
        return super().do_GET()

    def do_HEAD(self):
        return self.send_error(405)

    def do_POST(self):
        if self.path != '/api/recipe':
            return self.send_json(404, {'error': 'Not found.'})
        origin = self.headers.get('Origin')
        allowed = os.environ.get('PUBLIC_ORIGIN', '').rstrip('/')
        if origin and (origin != allowed if allowed else urlsplit(origin).netloc != self.headers.get('Host')):
            return self.send_json(403, {'error': 'Use Recipe Vault on its own site.'})
        if self.headers.get('Content-Type', '').split(';')[0].lower() != 'application/json':
            return self.send_json(415, {'error': 'Expected JSON.'})
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if not 0 < length <= 8192:
                raise ValueError()
            self.connection.settimeout(8)
            data = json.loads(self.rfile.read(length))
            url = data['url']
            if not isinstance(url, str):
                raise ValueError()
            public_url(url)
        except (ValueError, KeyError, TypeError, OSError, RecipeError):
            return self.send_json(400, {'error': 'Enter a public HTTPS recipe page URL.'})
        now = time.monotonic()
        with LOCK:
            for key in list(RECENT):
                if not RECENT[key] or RECENT[key][-1] < now-60:
                    del RECENT[key]
            history = RECENT[self.client_address[0]]
            while history and history[0] < now-60:
                history.popleft()
            if len(history) >= 12 or len(RECENT) > 4096:
                return self.send_json(429, {'error': 'Too many imports. Try again in a minute.'})
            history.append(now)
        if not SLOTS.acquire(blocking=False):
            return self.send_json(503, {'error': 'Importer is busy. Try again shortly.'})
        try:
            html, source = retrieve(url)
            self.send_json(200, {'recipe': extract(html, source)})
        except RecipeError as e:
            self.send_json(422, {'error': str(e)})
        except Exception:
            self.send_json(500, {'error': 'Recipe extraction failed. Try the recipe print page or paste its text.'})
        finally:
            SLOTS.release()


if __name__ == '__main__':
    ThreadingHTTPServer(('0.0.0.0', int(os.environ.get('PORT', '8000'))), Handler).serve_forever()
