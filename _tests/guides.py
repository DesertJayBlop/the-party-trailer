"""From repo root run python _tests/guides.py with Python Playwright and Chromium."""
import os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
import xml.etree.ElementTree as ET
import subprocess
from concurrent.futures import ThreadPoolExecutor
from playwright.sync_api import sync_playwright

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

site = 'https://thepartytrailer.co.nz/'
urls = [e.text for e in ET.parse('sitemap.xml').findall('.//{*}loc')]
assert len(set(urls)) == len(urls) == 9 and urls[0] == site
assert all(u.startswith(site) and '#' not in u for u in urls)
assert site+'sitemap.xml' in open('robots.txt').read()
paths = [u[len(site)-1:] for u in urls[1:]]
server = ThreadingHTTPServer(('127.0.0.1', 0), Quiet)
Thread(target=server.serve_forever, daemon=True).start()
base = f'http://127.0.0.1:{server.server_port}'
images = set()

def links(selector):
    return page.locator(selector).evaluate_all('(els)=>els.map(e=>e.getAttribute("href"))')

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    for width in (390, 1440):
        page = browser.new_page(viewport=dict(width=width, height=844), is_mobile=width<500, has_touch=width<500)
        page.set_default_timeout(4000)
        page.route('**/*', lambda r: r.continue_() if r.request.url.startswith(base+'/') and r.request.method=='GET' else r.abort())
        assert page.goto(base).ok
        assert sorted(links('.guide-links a')) == sorted(paths)
        assert page.locator('#whats-inside').count()
        unique = [set(),set(),set()]
        for path in paths:
            page.evaluate("localStorage.clear()")
            assert page.goto(base+path.rstrip('/')).ok and page.url == base+path
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            assert page.locator('figure img').evaluate('e=>e.naturalWidth>0')
            assert set(links('a')) <= set(paths+['/', '/#availability','/#whats-inside'])
            assert page.locator('link[rel=canonical]').get_attribute('href') == site+path[1:]
            def meta(key):
                return page.locator(f'meta[name="{key}"],meta[property="{key}"]').get_attribute('content')
            assert meta('og:url') == site+path[1:]
            assert meta('og:title') == page.title() == meta('twitter:title')
            assert meta('og:description') == meta('description') == meta('twitter:description')
            assert meta('og:image') == meta('twitter:image') == site+page.locator('img').get_attribute('src')[1:]
            images.add(meta('og:image'))
            for group, value in zip(unique,[page.title(),page.locator('h1').inner_text(),meta('description')]):
                assert value and value not in group
                group.add(value)
            assert 'NZ$200 per night' in page.inner_text('main')
            page.locator('.guide-top .btn').click()
            page.wait_for_url(base+'/#availability')
            page.locator('#availabilityNext').click()
            days = page.locator('button.day.request')
            days.nth(4).click()
            days.nth(6).click()
            page.wait_for_timeout(550)
            for i, state in enumerate(['start','between','end'],4):
                assert 'range-'+state in days.nth(i).get_attribute('class')
                assert days.nth(i).get_attribute('data-date')
                if state != 'between':
                    assert days.nth(i).evaluate("e=>getComputedStyle(e).backgroundColor") == 'rgb(22, 94, 83)'
                    assert page.locator('#hire'+state.title()).input_value() == days.nth(i).get_attribute('data-date')
            assert page.evaluate('document.querySelector("#addons").getBoundingClientRect().bottom > 0 && document.querySelector("#book").getBoundingClientRect().top > innerHeight')
            addon = page.locator('#addons .add-on-btn').first
            addon.click()
            assert addon.get_attribute('aria-pressed') == 'true'
            assert page.locator('.fire-kit-note').count()
            print(width, path, 'OK', flush=True)
        page.close()
    browser.close()
server.shutdown()

def verify(url):
    body = subprocess.check_output(['curl','-fsS','--retry','2','--max-time','45',url])
    assert body.startswith(b'\x89PNG') and body.endswith(b'IEND\xaeB`\x82')
    print(url, len(body), 'bytes')

with ThreadPoolExecutor(5) as pool:
    list(pool.map(verify, images))
