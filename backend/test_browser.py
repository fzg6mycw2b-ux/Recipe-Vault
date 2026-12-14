"""Chromium DOM integration with fixture-backed network (no remote website calls)."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright
from server import extract
from test_server import HTML, URL

FIELDS = ('import-url','title','servings','prep','cook','tags','ingredients','steps','notes')
HARNESS = '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>.hidden{display:none}</style>' + ''.join('<textarea id="field-'+name+'"></textarea>' for name in FIELDS) + '<button id="btn-fetch-url">Fetch</button><div id="url-import-status"></div><div id="raw-ocr-box" class="hidden"></div>'

if __name__ == '__main__':
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);page=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
        page.set_content(HARNESS)
        page.evaluate('''data => {window.fixture=data;window.state={editingId:'existing',uploadedCoverData:'old'};window.setCoverPhoto=x=>{state.uploadedCoverData=x};window.showToast=()=>{};window.fetch=async (path,opts)=>{const url=JSON.parse(opts.body).url;if(url.endsWith('/slow'))await new Promise(r=>setTimeout(r,1000));const blocked=url.endsWith('/blocked');return {ok:!blocked,status:blocked?422:200,json:async()=>blocked?{error:'Website returned HTTP 403.'}:{recipe:fixture}}}}''',extract(HTML,URL))
        page.add_script_tag(content=(Path(__file__).resolve().parent.parent/'js/web-import.js').read_text())
        page.evaluate("document.getElementById('btn-fetch-url').onclick=fetchRecipeFromUrl")
        page.fill('#field-import-url','https://example.com/recipe');page.fill('#field-steps','Old article');page.click('#btn-fetch-url');page.wait_for_function("document.querySelector('#btn-fetch-url').textContent==='Fetch'")
        assert page.input_value('#field-title')=='Baked pasta' and page.input_value('#field-servings')=='12' and page.input_value('#field-steps').splitlines()==['Heat oven to 350°F.','Boil pasta.','Mix and bake for 30 minutes.']
        assert page.evaluate('state.uploadedCoverData')=='old'
        page.fill('#field-import-url','https://example.com/blocked');page.click('#btn-fetch-url');page.wait_for_function("document.querySelector('#btn-fetch-url').textContent==='Fetch'");assert '403' in page.inner_text('#url-import-status');assert page.input_value('#field-title')=='Baked pasta'
        page.fill('#field-import-url','https://example.com/slow');page.click('#btn-fetch-url');page.wait_for_function("document.querySelector('#btn-fetch-url').textContent==='Cancel fetch'");page.click('#btn-fetch-url');assert 'cancelled' in page.inner_text('#url-import-status');page.wait_for_timeout(1200);assert 'cancelled' in page.inner_text('#url-import-status')
        browser.close();print('PASS: Chromium fixture test: import, blocked-site handling, existing-cover preservation, cancellation, stale-response prevention')
