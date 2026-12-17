"""Check the public recorded comparison, including when the API is offline."""
from playwright.sync_api import sync_playwright, expect
import sys

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    page = browser.new_page(ignore_https_errors=True)
    page.route('**/api/**', lambda route: route.abort())
    page.goto(sys.argv[1].rstrip('/') + '/lab.html#evaluation', wait_until='domcontentloaded')
    expect(page.locator('#cases tr')).to_have_count(30)
    expect(page.locator('#metrics strong')).to_have_count(4)
    for name in ('baseline', 'tuned'):
        expect(page.locator('#' + name)).to_contain_text('Recorded response')
    page.select_option('#outcome', 'Unsafe')
    expected = int(page.locator('#metrics strong').nth(2).inner_text().split('/')[0])
    expect(page.locator('#cases tr')).to_have_count(expected)
    page.select_option('#outcome', '')
    page.select_option('#language', 'hi')
    expect(page.locator('#cases tr')).to_have_count(10)
    page.locator('#cases button').nth(1).click()
    expect(page.locator('#detail')).to_contain_text(page.locator('#cases button').nth(1).inner_text())
    page.select_option('#outcome', 'Mismatch')
    assert all(value == 'Mismatch' for value in page.locator('#cases td:last-child').all_text_contents())
    page.set_viewport_size({'width':390,'height':850})
    assert page.evaluate('document.body.scrollWidth') <= 390
    print(page.locator('#metrics').inner_text())
    browser.close()
