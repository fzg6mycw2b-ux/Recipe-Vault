import json
import unittest
from unittest.mock import patch
from server import extract, public_ip, public_url, RecipeError, retrieve

URL = 'https://example.com/recipe/'
RECIPE = {'@type':'Recipe','name':'Baked pasta','recipeYield':'12 servings','prepTime':'PT20M','cookTime':'PT30M','recipeIngredient':['1 lb pasta','2 cups cheese','1 cup milk'],'recipeInstructions':[{'@type':'HowToStep','text':'Heat oven to 350°F.'},{'@type':'HowToSection','itemListElement':[{'@type':'HowToStep','text':'Boil pasta.'},{'@type':'HowToStep','text':'Mix and bake for 30 minutes.'}]}],'image':{'url':'/dish.jpg'}}
HTML = '<article><p>Here is a long mixer advertisement.</p><script type="application/ld+json">'+json.dumps({'@graph':[{'@type':'Article'},RECIPE]})+'</script></article>'
CARD = '<article><p>Sponsored mixer advertisement.</p><div class="wprm-recipe-container"><h2 class="wprm-recipe-name">Pasta</h2><span class="wprm-recipe-servings">12</span><li class="wprm-recipe-ingredient">1 lb pasta</li><div class="wprm-recipe-instruction-text">Boil pasta.<br>Drain well.</div></div></article>'

class Tests(unittest.TestCase):
    def test_schema(self):
        r=extract(HTML,URL)
        self.assertEqual(len(r['ingredients']),3);self.assertEqual(len(r['steps']),3)
        self.assertEqual(r['servings'],12);self.assertEqual(r['prep'],20);self.assertEqual(r['cook'],30)
        self.assertEqual(r['imageUrl'],'https://example.com/dish.jpg')
        self.assertFalse(any('advertisement' in x for x in r['steps']))
    def test_card(self):
        r=extract(CARD,URL);self.assertEqual(r['steps'],['Boil pasta. Drain well.']);self.assertEqual(r['servings'],12)
    def test_blog_only(self):
        with self.assertRaises(RecipeError):extract('<article>Ingredients: milk. Cook pasta.</article>',URL)
    def test_ambiguous(self):
        with self.assertRaises(RecipeError):extract('<script type="application/ld+json">'+json.dumps([RECIPE,{**RECIPE,'name':'Different recipe'}])+'</script>',URL)
    def test_incomplete(self):
        with self.assertRaises(RecipeError):extract('<script type="application/ld+json">'+json.dumps({**RECIPE,'recipeInstructions':[]})+'</script>',URL)
    def test_private_ips(self):
        for ip in ('127.0.0.1','10.0.0.1','169.254.169.254','::1','::ffff:127.0.0.1','224.0.0.1','fc00::1'):
            self.assertFalse(public_ip(ip),ip)
        self.assertTrue(public_ip('8.8.8.8'))
    def test_invalid_urls(self):
        for url in ('file:///etc/passwd','http://example.com','https://user:pw@example.com','https://example.com:8443','https://localhost'):
            with self.assertRaises(RecipeError):public_url(url)
    def test_private_dns(self):
        with patch('server.socket.getaddrinfo',return_value=[(2,1,6,'',('127.0.0.1',443))]):
            with self.assertRaises(RecipeError):retrieve('https://example.com')

if __name__=='__main__':unittest.main()

import os
import json
import unittest
from unittest.mock import patch, Mock
from server import authorize, public_ip, retrieve, RecipeError, clean

class SecurityTests(unittest.TestCase):
    def test_default_deny(self):
        with patch.dict(os.environ, {}, clear=True):
            self.assertIsNone(authorize('Bearer fake'))
    def test_no_token(self):
        with patch.dict(os.environ, {'FIREBASE_PROJECT_ID':'test','FIREBASE_WEB_API_KEY':'public','IMPORT_ALLOWED_UIDS':'alice'}, clear=True):
            with patch('server.http.client.HTTPSConnection') as conn:
                self.assertIsNone(authorize(None))
                conn.assert_not_called()
    def test_private_dns_including_mixed_addresses(self):
        for ips in [('169.254.169.254',),('8.8.8.8','10.0.0.1')]:
            with patch('server.socket.getaddrinfo',return_value=[(2,1,6,'',(ip,443)) for ip in ips]):
                with self.assertRaises(RecipeError): retrieve('https://example.com')
    def test_transition_ipv6(self):
        self.assertFalse(public_ip('2002:a00:1::1'))
        self.assertFalse(public_ip('64:ff9b::a00:1'))
    def test_text_is_not_executable(self):
        self.assertEqual(clean('<b>Mix</b><script>alert(1)</script><iframe src="https://evil.example"></iframe> well'),'Mix well')
    def test_google_rejects_invalid_token(self):
        with patch.dict(os.environ, {'FIREBASE_PROJECT_ID':'test','FIREBASE_WEB_API_KEY':'public','IMPORT_ALLOWED_UIDS':'alice'}, clear=True):
            with patch('server.http.client.HTTPSConnection') as factory:
                factory.return_value.getresponse.return_value.status=401
                self.assertIsNone(authorize('Bearer fake'))
