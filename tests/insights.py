"""Check on-device analysis and Shopify handoff with simulated HTTP responses."""
import sys
from playwright.sync_api import sync_playwright,expect
base=sys.argv[1].rstrip('/')
errors=[]
calls=[]
diagnostic=None
def respond(route):
    req=route.request
    path=req.url.split('?')[0].split('/')[-1]
    headers={'access-control-allow-origin':'*','access-control-allow-headers':'apikey,authorization,content-type'}
    if req.method=='OPTIONS':return route.fulfill(status=200,headers=headers)
    if path=='aegis_members':data=[dict(role='agent')]
    elif path=='aegis_tickets':
        data=[dict(id=i,subject='Refund for broken screen '+str(i),order=str(123+i),owner='',priority='Normal',amount='50',stage='Open',due=1800000000000,created=1700000000000,updated=1700000000000,events=[dict(at=1700000000000,note='STAFF-ONLY',change='Created')],last_sender='Customer') for i in [1,2]]
    elif path=='aegis_thread':
        data=[dict(sender=sender,body=body,sent='2026-01-01') for sender,body in [
         ('Customer','My screen is broken. I need a refund.'),('Support','Please confirm the screen issue.'),
         ('Customer','The screen cracked yesterday.'),('Customer','Do not refund me. <img src=x>')]]
    elif path=='shopify-order':
        assert req.headers['authorization']=='Bearer fixture'
        if diagnostic:return route.fulfill(json=dict(status=diagnostic),headers=headers)
        if req.post_data_json=={'operation':'connection'}:
            return route.fulfill(json=dict(status='connected',dev=True,hasOrders=True,sample='126'),headers=headers)
        ref=req.post_data_json['reference']
        assert req.post_data_json=={'reference':ref}
        calls.append(ref)
        data=dict(status='found',reference=ref,paid=50000,refunded=2500,financial='PARTIALLY_REFUNDED',fulfillment='FULFILLED',checked=1760000000000) if ref=='124' else dict(status='disconnected')
        if ref=='126':data=dict(status='development',reference=ref,financial='PAID',fulfillment='FULFILLED',previewReceived='499.90 INR',previewRefunded='0 INR')
    elif path=='aegis_tools':data=[]
    else:raise ValueError(path)
    route.fulfill(json=data,headers=headers)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    p=browser.new_page(ignore_https_errors=True)
    p.set_default_timeout(10000)
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.add_init_script('''delete window.WebSocket;
    Object.defineProperty(window,'LanguageModel',{value:{availability:async()=>'available',
    create:async()=>({prompt:async text=>{window.sample=text;return 'Sample handoff'},destroy(){}})}})''')
    p.route('https://*.supabase.co/**',respond)
    p.goto(base+'/review.html')
    p.fill('#order','124')
    assert p.locator('#shopLookup').is_hidden()
    p.evaluate("""sessionStorage.setItem('aegis.team.'+new URL(teamUrl).hostname,JSON.stringify({role:'agent',token:'fixture',until:Date.now()+3600000}))""")
    p.goto(base+'/#assistant')
    p.click('[data-match="1"]')
    expect(p.locator('#intel')).to_contain_text('Conversation highlights')
    expect(p.locator('#intel')).to_contain_text('Withdrawal')
    assert not p.locator('#intel img').count()
    assert 'STAFF-ONLY' not in p.input_value('#draft')
    assert 'STAFF-ONLY' not in p.locator('#intel').inner_text()
    assert len(p.locator('#intel blockquote').all())==3
    p.click('#shopLookup button:last-child')
    expect(p.locator('[name=paid]')).to_have_value('500.00')
    p.fill('[name=limit]','100')
    p.select_option('[name=intent]','yes')
    p.check('[name=identity]')
    p.click('#policyForm button')
    expect(p.locator('#recommendation')).to_contain_text('Possible withdrawal')
    p.get_by_text('Create private AI briefing on this device').click()
    expect(p.locator('#intel')).to_contain_text('Sample handoff')
    assert 'STAFF-ONLY' not in p.evaluate('window.sample')
    assert 'Sample handoff' not in p.input_value('#draft')
    p.click('#intel summary')
    p.click('#intel details button')
    expect(p.locator('#shopLookup')).to_contain_text('not connected')
    p.goto(base+'/review.html#order=124&amount=20')
    p.check('#identity')
    p.click('#shopLookup button:last-child')
    expect(p.locator('#paid')).to_have_value('500.00')
    expect(p.locator('#refunded')).to_have_value('25.00')
    assert not p.is_checked('#identity')
    p.fill('#order','TEST-112')
    assert p.locator('#shopLookup').is_hidden()
    expect(p.locator('#paid')).to_have_value('')
    p.click('#checkShop')
    expect(p.locator('#shopStatus')).to_contain_text('Enter 126')
    p.fill('#order','126')
    expect(p.locator('#shopLookup')).to_contain_text('Preview only')
    expect(p.locator('#shopLookup')).to_contain_text('499.90 INR')
    expect(p.locator('#shopLookup button')).to_have_count(1)
    expect(p.locator('#paid')).to_have_value('')
    assert calls==['124','125','124','126'],calls
    diagnostic='restricted'
    p.click('#checkShop')
    expect(p.locator('#shopStatus')).to_contain_text('Order scope granted')
    diagnostic='protected'
    p.fill('#order','1001')
    expect(p.locator('#shopLookup')).to_contain_text('protected customer data')
    expect(p.locator('#paid')).to_have_value('')
    assert not errors,errors
    print('Insights, message isolation, related tickets, withdrawal, amount copy and source separation passed')
