"""Customer and agent journeys in isolated browsers using synthetic Supabase responses."""
import sys
from playwright.sync_api import sync_playwright,expect
base=sys.argv[1].rstrip('/')
rows=[]
messages=[]
errors=[]
ready=False
def respond(route):
    req=route.request
    path=req.url.split('?')[0].split('/')[-1]
    headers={'access-control-allow-origin':'*','access-control-allow-headers':'apikey,authorization,content-type'}
    if req.method=='OPTIONS':
        return route.fulfill(status=200,headers=headers)
    body=req.post_data_json if req.post_data else {}
    if path=='aegis_portal_ready':
        return route.fulfill(status=200 if ready else 404,json=ready,headers=headers)
    if path=='signup':
        data={'id':'customer'}
    elif path=='token':
        data=dict(access_token=body['email'],expires_in=3600,refresh_token='test',user=dict(id='fixture'))
    elif path=='aegis_members':
        data=[dict(role='agent')]
    elif path=='aegis_tickets':
        data=rows
    elif path=='aegis_mine':
        data=[dict(id=1,subject=r['subject'],reference=r['order'],stage=r['stage'],updated=r['updated'],sender=r['last_sender']) for r in rows]
    elif path=='aegis_open':
        rows.append(dict(id=1,subject=body['title'],order=body['reference'],owner='',priority='Normal',amount='',stage='Open',due=1800000000000,created=1700000000000,updated=1700000000000,events=[dict(at=1700000000000,note='PRIVATE',change='Created')],last_sender='Customer'))
        messages.append(dict(sender='Customer',body=body['message'],sent='2026-01-01'))
        data=1
    elif path=='aegis_thread':
        data=messages
    elif path=='aegis_reply':
        sender='Support' if 'agent@' in req.headers['authorization'] else 'Customer'
        messages.append(dict(sender=sender,body=body['message'],sent='2026-01-02'))
        rows[0]['last_sender']=sender
        rows[0]['updated']+=1
        data=1
    else:
        assert path=='logout',path
        data={}
    route.fulfill(json=data,headers=headers)
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    def tab():
        p=b.new_page(ignore_https_errors=True)
        p.set_default_timeout(8500)
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.add_init_script('delete window.WebSocket')
        p.route('https://*.supabase.co/**',respond)
        return p
    c=tab()
    c.goto(base+'/support.html')
    expect(c.locator('#notice')).to_contain_text('setup')
    expect(c.locator('#enter')).to_be_disabled()
    ready=True
    c.reload()
    c.click('#toggle')
    c.fill('#email','customer@example.invalid')
    c.fill('#password','fake-password')
    c.click('#enter')
    expect(c.locator('#notice')).to_contain_text('confirmation')
    c.fill('#password','fake-password')
    c.click('#enter')
    c.fill('#reference','Test-11')
    c.fill('#subject','Parcel missing')
    c.fill('#message','Please check <img src=x>')
    c.click('#create button')
    c.click('#requests button')
    expect(c.locator('.conversation article')).to_contain_text('<img src=x>')
    assert not c.locator('.conversation img').count()
    for width in (320,390,1024):
        c.set_viewport_size({'width':width,'height':740})
        assert c.evaluate('document.body.scrollWidth')<=width
    c.keyboard.press('Escape')
    a=tab()
    a.goto(base+'/#tickets')
    a.click('#accountButton')
    a.fill('#loginEmail','agent@example.invalid')
    a.fill('#loginPassword','fake')
    a.click('#signIn')
    a.click('#rows button')
    expect(a.locator('#activity')).to_contain_text('PRIVATE')
    a.click('#customerChat')
    a.fill('.conversation textarea','We are checking.')
    a.click('.conversation button[type=submit]')
    expect(a.locator('.conversation section')).to_contain_text('We are checking.')
    c.click('#refresh')
    expect(c.locator('#requests')).to_contain_text('Support replied')
    c.click('#requests button')
    expect(c.locator('.conversation section')).to_contain_text('We are checking.')
    assert 'PRIVATE' not in c.inner_text('body')
    c.fill('.conversation textarea','Thanks!')
    c.click('.conversation button[type=submit]')
    expect(c.locator('.conversation section')).to_contain_text('Thanks!')
    c.keyboard.press('Escape')
    c.click('#exit')
    expect(c.locator('#enter')).to_be_visible()
    assert not errors,errors
    print('Readiness, registration, sign-in, ticket, agent and customer replies, privacy, widths, logout passed')
