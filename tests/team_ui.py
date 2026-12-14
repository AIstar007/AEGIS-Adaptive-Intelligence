"""Simulate Supabase HTTP responses in Chromium. No credentials or records leave the test."""
import sys
from playwright.sync_api import sync_playwright,expect

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    t=browser.new_page(ignore_https_errors=True)
    t.set_default_timeout(7000)
    records=[]
    errors=[]
    t.on('pageerror',lambda e: errors.append(str(e)))
    role='agent'
    def respond(route):
        req=route.request
        headers={'access-control-allow-origin':'*','access-control-allow-headers':'apikey,authorization,content-type'}
        if req.method=='OPTIONS':
            return route.fulfill(status=200,headers=headers)
        path=req.url.split('?')[0].split('/')[-1]
        if path=='token':
            data={'access_token':'test-only','expires_in':3600}
        else:
            assert req.headers['authorization']=='Bearer test-only'
            if path=='aegis_members':
                data=[{'role':role}]
            elif path=='aegis_tickets':
                data=records
            elif path=='aegis_save':
                body=req.post_data_json
                assert body['ticket_id'] is None
                records.append(dict(body['fields'],id=1,events=[dict(at=1700000000000,note='',change='Created')],created=1700000000000,updated=1700000000000))
                data=1
            else:
                assert path=='logout'
                data={}
        route.fulfill(json=data,headers=headers)
    t.route('https://*.supabase.co/**',respond)
    t.goto(sys.argv[1])
    def signin():
        t.click('#accountButton')
        t.fill('#loginEmail','test@example.invalid')
        t.fill('#loginPassword','fixture')
        t.click('#signIn')
        expect(t.locator('#accountButton')).to_contain_text(role)
    def logout():
        t.click('#accountButton')
        t.click('#logout')
        expect(t.locator('#accountButton')).to_contain_text('Team sign-in')
        expect(t.locator('#rows')).not_to_contain_text('Shared')
    signin()
    t.click('#create')
    t.fill('[name=subject]','Shared')
    t.fill('[name=order]','QA-1')
    assert t.locator('[name=stage] option[value=Resolved]').get_attribute('disabled') is not None
    t.click('#save')
    expect(t.locator('#rows')).to_contain_text('Shared')
    logout()
    role='viewer'
    signin()
    t.click('#rows button')
    assert t.locator('[name=subject]').is_disabled()
    assert t.locator('#save').is_hidden()
    t.click('#close')
    logout()
    assert not errors,errors
    print('Mock team sign-in, agent save, viewer restrictions, local separation and logout passed')
