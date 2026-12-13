"""Check appearance preferences and chart interactions with Playwright."""
import sys
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium', args=['--no-sandbox'])
    t = browser.new_page(ignore_https_errors=True, viewport={'width':1360,'height':920})
    t.set_default_timeout(8000)
    base=sys.argv[1].rstrip('/')
    errors=[]
    t.on("pageerror",lambda e:errors.append(str(e)))
    t.goto(base)
    t.keyboard.press('Control+k')
    t.fill('#commands input','create')
    t.keyboard.press('Enter')
    t.fill('[name=subject]', 'Check partial refund')
    t.fill('[name=order]', 'A-654')
    t.click('#save')
    expect(t.locator('#toast')).to_be_visible()
    t.click('#trend')
    t.locator('#volume .bar').last.press('Enter')
    expect(t.locator('#dayList')).to_contain_text('Check partial refund')
    t.click('#dayList button')
    expect(t.locator('#editor')).to_be_visible()
    t.click('#close')
    t.hover('#stages button:first-child')
    expect(t.locator('#ring')).to_contain_text('100%')
    t.click('#motion')
    for theme in ['Ocean','Canyon','Forest','Midnight']:
        t.click('[data-swatch='+theme+']')
        expect(t.locator('html')).to_have_attribute('data-theme',theme)
        t.screenshot(path='/tmp/'+theme+'.png')
    t.reload()
    expect(t.locator('#trend')).to_have_attribute('aria-pressed','true')
    expect(t.locator('#motion')).to_have_attribute('aria-pressed','false')
    t.click('#motion')
    t.emulate_media(reduced_motion='reduce')
    expect(t.locator('#motion')).to_be_disabled()
    for path in ['/review.html','/lab.html','/#monitor']:
        t.goto(base+path)
        expect(t.locator('html')).to_have_attribute('data-theme','Midnight')
        assert t.evaluate('document.getAnimations().length')==0
        t.screenshot(path='/tmp/t-'+path[1:]+'.png')
    t.set_viewport_size({'width':360,'height':740})
    t.click('.menu')
    t.click('[data-swatch=Canyon]')
    assert t.evaluate('document.body.scrollWidth')==360
    assert not errors,errors
    print('Themes, persistence, reduced motion, daily details, keyboard and mobile passed')
