"""Run with Playwright, Pillow and zxing-cpp. Synthetic requests only."""
import sys,io
from PIL import Image
import zxingcpp
from playwright.sync_api import sync_playwright,expect
base=sys.argv[1].rstrip('/')
rows=[]
errors=[]
code='e826ad45-c632-44ee-a1ef-9a248a0c4735'
def respond(route):
    req=route.request
    headers={'access-control-allow-origin':'*','access-control-allow-headers':'apikey,authorization,content-type'}
    if req.method=='OPTIONS':return route.fulfill(status=200,headers=headers)
    args=req.post_data_json
    if req.url.endswith('aegis_test_checkout'):
        assert args['code']==code and 'authorization' not in req.headers
        if args['action']=='preview':data=dict(amount=rows[0]['amount'],expires=rows[0]['expires'])
        else:
            rows[0].update(state='Collected',secret=None)
            data='Collected'
    else:
        assert req.url.endswith('aegis_test_payments') and req.headers['authorization']=='Bearer mock'
        op,p=args['op'],args['p']
        data=True
        if op=='list':data=rows
        elif op=='start':
            rows.insert(0,dict(**p,state='Pending',created='2026-12-14',expires='2099-01-01',secret=code if p['method']=='UPI' else None,events=[]))
        elif op=='collect':rows[0]['state']='Collected'
        elif op=='reconcile':
            rows[0]['state']='Reconciled' if rows[0]['amount']==p['amount'] else 'Mismatch'
        else:raise ValueError(op)
    route.fulfill(json=data,headers=headers)
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    def page():
        t=b.new_page(ignore_https_errors=True)
        t.set_default_timeout(10000)
        t.route('https://*.supabase.co/**',respond)
        t.on('pageerror',lambda e:errors.append(str(e)))
        return t
    t=page()
    t.goto(base+'/payments.html')
    expect(t.locator('#welcome')).to_be_visible()
    t.evaluate("""sessionStorage.setItem('aegis.team.'+new URL(teamUrl).hostname,JSON.stringify({role:'supervisor',token:'mock',until:Date.now()+3600000}))""")
    t.reload()
    expect(t.locator('#pendingCount')).to_have_text('0')
    def checkout(method):
        t.fill('#reference','TEST-'+method)
        t.fill('#amount','549.99')
        t.select_option('#method',method)
        t.click('#start button')
        expect(t.locator('#summary')).to_contain_text('Pending')
    checkout('UPI')
    qr=Image.open(io.BytesIO(t.locator('#qr svg').screenshot())).convert('RGB')
    url=zxingcpp.read_barcode(qr).text
    assert url==base+'/simulate.html#'+code
    t.screenshot(path='/tmp/testpay.png')
    for w in [320,390,768,1100]:
        t.set_viewport_size({'width':w,'height':800})
        assert t.evaluate('document.body.scrollWidth')<=w,w
    s=page()
    s.goto(url)
    expect(s.locator('#value')).to_contain_text('549.99')
    s.click('#success')
    expect(s.locator('#msg')).to_contain_text('recorded')
    t.click('#reload')
    expect(t.locator('#summary')).to_contain_text('Collected')
    for value,result in [('549.00','Mismatch'),('549.99','Reconciled')]:
        t.fill('#receipt','TEST-QA')
        t.fill('#reported',value)
        t.click('#match button')
        expect(t.locator('#summary')).to_contain_text(result)
    t.click('#back')
    checkout('COD')
    expect(t.locator('#qrBox')).to_be_hidden()
    t.click('#collect')
    expect(t.locator('#summary')).to_contain_text('Collected')
    t.select_option('#state','Reconciled')
    expect(t.locator('#ledger button')).to_have_count(1)
    assert not errors,errors
    print('Decoded QR, simulated second device, reconciliation, COD, filters and mobile layout passed')
