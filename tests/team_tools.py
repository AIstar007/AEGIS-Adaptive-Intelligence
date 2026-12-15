"""Mock remote services. Exercise invitations and shared review flow without customer data."""
import sys
from playwright.sync_api import sync_playwright,expect
base=sys.argv[1].rstrip('/')
rows=[]
errors=[]
pending=[]
role='supervisor'
def handle(route):
    r=route.request
    h={'access-control-allow-origin':'*','access-control-allow-headers':'apikey,authorization,content-type'}
    if r.method=='OPTIONS':return route.fulfill(status=200,headers=h)
    path=r.url.split('?')[0].split('/')[-1]
    if path=='token':
        data=dict(user=dict(id='qa'),access_token='fake',refresh_token='test',expires_in=3600)
    elif path=='aegis_members': data=[dict(role=role)]
    elif path=='aegis_tickets':data=[]
    elif path=='logout':data={}
    elif path=='shopify-order':data={'status':'disconnected'}
    else:
        assert path=='aegis_tools',path
        op=r.post_data_json['op']
        p=r.post_data_json['p']
        if op=='roster':data=dict(members=[{'email':'admin@example.invalid','self':True,'role':'supervisor'}],pending=pending,audit=[])
        elif op=='invite':
            pending.append(dict(**p,expires='2026-12-30'))
            data='00000000-0000-0000-0000-000000000001'
        elif op=='history':data=rows
        elif op=='record':
            assert p['method']=='UPI'
            rows.append(dict(**p,time='2026-12-15',reviewer='abcd1234'))
            data=p['decision']
        elif op=='claim':
            assert p['code']=='00000000-0000-0000-0000-000000000001'
            data=True
        else:raise ValueError(op)
    route.fulfill(json=data,headers=h)
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    def login(code=None):
        page=b.new_page(ignore_https_errors=True)
        page.set_default_timeout(9000)
        page.add_init_script('delete window.WebSocket')
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.route('https://*.supabase.co/**',handle)
        page.goto(base)
        page.click('#accountButton')
        page.fill('#loginEmail',role+'@example.invalid')
        page.fill('#loginPassword','test')
        if code:
            page.click('#login summary')
            page.fill('#invitation',code)
        page.click('#signIn')
        expect(page.locator('#accountButton')).to_contain_text(role)
        return page
    t=login()
    t.click('#accountButton')
    t.click('#manage')
    expect(t.locator('#members')).to_contain_text('admin@example.invalid')
    t.fill('#inviteEmail','viewer@example.invalid')
    t.click('#inviteForm button')
    expect(t.locator('#pending')).to_contain_text('viewer@example.invalid')
    code=t.input_value('#code')
    t.set_viewport_size({'width':360,'height':740})
    assert t.locator('#admin').evaluate('d=>d.scrollWidth<=d.clientWidth')
    t.goto(base+'/review.html')
    expect(t.locator('#reviewScope')).to_contain_text('supervisor')
    for k,v in [('order','T-1'),('paid','100'),('refunded','0'),('requested','80'),('threshold','50')]:t.fill('#'+k,v)
    t.select_option('#method','UPI')
    t.select_option('#intent','yes')
    t.check('#identity')
    t.check('#supervisor')
    t.click('#caseForm .primary')
    t.click('#save')
    expect(t.locator('#save')).to_have_text('Saved to team history')
    assert not t.evaluate("localStorage.getItem('aegis.reviews.v1')")
    role='viewer'
    v=login(code)
    assert v.locator('#manage').is_hidden()
    v.goto(base+'/review.html#history')
    expect(v.locator('#rows')).to_contain_text('UPI')
    expect(v.locator('#rows')).not_to_contain_text('Delete')
    v.click('#rows button')
    assert v.input_value('#method')=='UPI'
    assert v.locator('#supervisor').is_disabled()
    assert v.locator('#save').is_hidden()
    assert not errors,errors
    print('Team invite, mobile admin, review, payment method, cross-browser history and viewer checks passed')
