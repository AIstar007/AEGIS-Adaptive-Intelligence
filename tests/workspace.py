"""Verify wide and phone layouts and dashboard shortcuts."""
from playwright.sync_api import sync_playwright, expect
import sys

with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    t=b.new_page(ignore_https_errors=True,viewport={'width':2048,'height':1054})
    t.set_default_timeout(8000)
    base=sys.argv[1].rstrip('/')
    errors=[]
    t.on('pageerror',lambda e:errors.append(str(e)))
    t.goto(base)
    expect(t.locator('#workbench')).to_be_visible()
    expect(t.locator('#probeTrail i')).to_have_count(30,timeout=18000)
    t.screenshot(path='/tmp/wide.png')
    t.click('#refresh')
    expect(t.locator('#probeTrail .success')).to_have_count(2,timeout=18000)
    t.click('#dataTab')
    expect(t.locator('#range')).to_be_visible()
    t.click('#workTab')
    for path,selector in [('history','#history'),('import','#importDialog')]:
        t.click('a[href="/review.html#'+path+'"]')
        expect(t.locator(selector)).to_be_visible()
        t.goto(base)
    for w in (320,390,620,768,981,1200,1440):
        t.set_viewport_size({'width':w,'height':900})
        assert t.evaluate('document.body.scrollWidth')<=w,w
    assert not errors,errors
    print('Workspace, analytics, health, history and CSV links passed')
