"""Use an isolated Chromium profile and simulated Supabase token rotation."""
import sys
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect

url=sys.argv[1].rstrip('/')+'/#board'
generation=0
failure=0
errors=[]
headers={'access-control-allow-origin':'*','access-control-allow-headers':'apikey,authorization,content-type'}

def respond(route):
    global generation
    req=route.request
    if req.method=='OPTIONS':
        return route.fulfill(status=200,headers=headers)
    path=req.url.split('?')[0].split('/')[-1]
    if path=='token':
        if 'refresh_token' in req.url:
            assert req.post_data_json=={'refresh_token':f'r{generation}'}
            if failure:
                return route.fulfill(status=failure,json={},headers=headers)
            generation+=1
        data=dict(access_token=f'a{generation}',refresh_token=f'r{generation}',expires_in=3600,user={'id':'agent-1'})
    elif path=='logout':
        data={}
    else:
        if req.headers.get('authorization')!=f'Bearer a{generation}':
            return route.fulfill(status=401,json={},headers=headers)
        data=[dict(role='agent')] if path=='aegis_members' else []
    route.fulfill(json=data,headers=headers)

def start():
    ctx=pw.chromium.launch_persistent_context(profile,executable_path='/usr/bin/chromium',
        args=['--no-sandbox'],ignore_https_errors=True)
    ctx.set_default_timeout(9500)
    ctx.route('https://*.supabase.co/**',respond)
    ctx.add_init_script("delete window.WebSocket")
    ctx.on('weberror',lambda e:errors.append(str(e.error)))
    return ctx

def visit():
    page=ctx.new_page()
    page.goto(url,wait_until='domcontentloaded')
    return page

def signin(page,remember):
    page.locator('#remember').set_checked(remember)
    page.fill('#loginEmail','test@example.invalid')
    page.fill('#loginPassword','fixture')
    page.click('#signIn')
    page.wait_for_function("typeof synced!=='undefined' && synced")
    expect(page.locator('#accountButton')).to_contain_text('agent')

def age(page):
    page.evaluate("""()=>{
      const key=Object.keys(localStorage).find(k=>k.startsWith('aegis.team.'));
      const s=JSON.parse(localStorage[key]);
      s.until=Date.now()-86400000;
      localStorage[key]=JSON.stringify(s);
    }""")

with TemporaryDirectory() as profile, sync_playwright() as pw:
    ctx=start()
    t=visit()
    t.click('#accountButton')
    signin(t,True)
    age(t)
    # Close the app tab before shutting down the persistent Chromium profile.
    t.wait_for_timeout(2000)  # allow Chromium to flush its batched storage writes
    t.close()
    ctx.close()
    ctx=start()
    a=visit()
    b=visit()
    for p in [a,b]:
        p.wait_for_function("typeof synced!=='undefined' && synced")
    assert generation==1
    age(a)
    a.evaluate('load()')
    b.evaluate('load()')
    for p in [a,b]:
        p.wait_for_function("localStorage[Object.keys(localStorage).find(k=>k.startsWith('aegis.team.'))].includes('r2')")
    assert generation==2
    failure=503
    age(b)
    b.evaluate('load()')
    expect(b.locator('#alert')).to_contain_text('Team queue unavailable')
    failure=0
    b.evaluate("window.dispatchEvent(new Event('online'))")
    b.wait_for_function('synced')
    assert generation==3
    b.click('#accountButton')
    b.click('#logout')
    for p in [a,b]:
        expect(p.locator('#accountButton')).to_contain_text('Team sign-in')
    a.close()
    b.wait_for_load_state("networkidle")
    b.click('#accountButton')
    signin(b,True)
    failure=400
    age(b)
    b.reload()
    expect(b.locator('#accountTitle')).to_have_text('Team session expired')
    b.keyboard.press('Escape')
    expect(b.locator('#account')).to_be_visible()
    failure=0
    signin(b,False)
    other=visit()
    expect(other.locator('#accountButton')).to_contain_text('Team sign-in')
    assert not errors,errors
    ctx.close()
    print('Browser restart, rotation, two tabs, offline recovery, logout, expiry and tab-only login passed')
