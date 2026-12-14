"""Run against local or deployed web app. Synthetic tickets stay in a temporary browser."""
from playwright.sync_api import sync_playwright,expect
import sys
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    t=b.new_page(ignore_https_errors=True,viewport={'width':1500,'height':980})
    errors=[]
    t.on('pageerror',lambda e:errors.append(str(e)))
    t.set_default_timeout(7000)
    t.goto(sys.argv[1].rstrip('/')+'/#board',wait_until='domcontentloaded')
    for n,subject in enumerate(['Parcel not received','Refund status','Duplicate order']):
        t.click('#create')
        t.fill('[name=subject]',subject)
        t.fill('[name=order]','ORD-'+str(n))
        t.fill('[name=owner]',['Jo','Sam','Jo'][n])
        t.fill('[name=due]',['2024-01-02T10:00','2030-01-02T10:00','2030-03-02T10:00'][n])
        t.click('#save')
        expect(t.locator('.issue')).to_have_count(n+1)
    first=t.locator('.issue').first
    expect(first).to_contain_text('Urgent by deadline')
    first.drag_to(t.locator('[data-lane="In progress"] h3'))
    lane=t.locator('[data-lane="In progress"]')
    expect(lane).to_contain_text('Parcel not received')
    lane.locator('select').select_option('Waiting')
    waiting=t.locator('[data-lane=Waiting]')
    expect(waiting).to_contain_text('Parcel not received')
    waiting.locator('select').select_option('Resolved')
    t.click('#save')
    expect(t.locator('#error')).to_contain_text('work note')
    t.fill('[name=note]','Reviewed receipt')
    t.click('#save')
    expect(t.locator('[data-lane=Resolved]')).to_contain_text('Parcel not received')
    t.click('[data-lane=Resolved] .issueTitle')
    t.click('#notesOnly')
    expect(t.locator('#activity div')).to_have_count(1)
    t.click('#close')
    t.click('#bell')
    t.click('#readAll')
    expect(t.locator('#unread')).to_be_hidden()
    t.click('#dismiss')
    t.screenshot(path='/tmp/board.png',full_page=True)
    t.click('nav a[href="#dashboard"]')
    t.click('#dataTab')
    t.click('[data-person="Jo"]')
    expect(t.locator('#rows tr')).to_have_count(1)
    expect(t.locator('#rows')).to_contain_text('Duplicate order')
    t.click('#boardTab')
    for width in (320,390,800,1024,1440):
        t.set_viewport_size({'width':width,'height':850})
        assert t.evaluate('document.body.scrollWidth')<=width,width
    assert not errors,errors
    print('Passed drag, move menu, SLA boost, close, timeline, alerts, analytics and mobile widths')
