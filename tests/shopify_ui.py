"""Exercise the supervisor path with intercepted Supabase requests only."""
import sys
from playwright.sync_api import sync_playwright,expect
state=[]
actions=[]
def respond(route):
    req=route.request
    headers={'access-control-allow-origin':'*','access-control-allow-headers':'apikey,authorization,content-type'}
    if req.method=='OPTIONS':return route.fulfill(status=200,headers=headers)
    if 'aegis_tools' in req.url:return route.fulfill(json=[],headers=headers)
    body=req.post_data_json
    assert body['reference']=='1001'
    if body.get('operation')!='sandbox':
        return route.fulfill(json=dict(status='development',reference='1001',sandbox=True,previewReceived='1878 INR',previewRefunded='0 INR'),headers=headers)
    action=body['action']
    actions.append(action)
    if action=='request':
        assert body['amount']==10000
        state.append(dict(id='test',amount=10000,current=True,state='requested',requester='agent',created='2026-01-01'))
    if action=='approve':
        assert body['id']=='test'
        state[0].update(state='completed',supervisor='super',reviewed='2026-01-02',finished='2026-01-02',receipt='321')
    route.fulfill(json=dict(status='sandbox',eligible=True,write=True,paid=187800,refunded=0,gateway='Bogus Gateway',history=state),headers=headers)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    p=browser.new_page(ignore_https_errors=True,viewport=dict(width=390,height=820))
    p.set_default_timeout(6000)
    p.route('https://*.supabase.co/**',respond)
    p.add_init_script("""delete window.WebSocket; sessionStorage.setItem('aegis.team.wyydljfqkmpbhohktkbk.supabase.co',JSON.stringify({role:'supervisor',token:'fixture',until:Date.now()+3600000}))""")
    p.goto(sys.argv[1]+'/review.html#order=1001')
    p.get_by_text('Open test refund').click()
    p.fill('#sandboxBody input','2000')
    p.get_by_text('Request test refund').click()
    assert actions==['inspect']
    p.fill('#sandboxBody input','100')
    p.get_by_text('Request test refund').click()
    p.locator('#sandboxBody .primary').click()
    expect(p.locator('#sandboxBody')).to_contain_text('Shopify refund #321')
    assert actions==['inspect','request','approve']
    assert p.locator('#shopSandbox').evaluate('d=>d.scrollWidth<=d.clientWidth')
    p.click('#sandboxClose')
    expect(p.locator('#paid')).to_have_value('')
    print('Mobile sandbox request, validation, approval, history and manual form isolation passed')
