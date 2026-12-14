"""Assistant regression checks. Uses an isolated browser and synthetic local cases."""
import sys
from playwright.sync_api import sync_playwright,expect

with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    t=b.new_page(ignore_https_errors=True)
    t.set_default_timeout(8000)
    errors=[]
    t.on('pageerror',lambda e: errors.append(str(e)))
    t.add_init_script('''Object.defineProperty(window, "LanguageModel", {value:{
      availability: async()=>"available",
      create: async()=>({prompt:async input=>{window.lastPrompt=input;return "Test rewrite"},destroy(){}})
    }})''')
    t.goto(sys.argv[1].rstrip('/')+'/#assistant',wait_until='domcontentloaded')
    t.click('#helperClose')
    for i,subject in enumerate(['Parcel not received','Normal refund never received <urgent>', 'Do not refund anything','charged twice']):
        t.click('#create')
        t.fill('[name=subject]',subject)
        t.fill('[name=order]','ORD-'+str(i%2))
        t.fill('[name=amount]',str(200+i*400))
        t.fill('[name=owner]','Sam' if i else 'Jess')
        t.fill('[name=note]','PRIVATE-DO-NOT-INCLUDE')
        t.fill('[name=due]','2024-12-01T10:00')
        t.click('#save')
        expect(t.locator('#rows tr')).to_have_count(i+1)
    sent=[]
    t.on('request',lambda r:sent.append(r.url))
    t.click('#ask')
    def ask(text,n):
        t.fill('#question',text)
        expect(t.locator('#matches button')).to_have_count(n)
    ask('Who has the most work?',4)
    expect(t.locator('#answer')).to_contain_text('Sam')
    ask('delivery',1)
    ask('overdue tickets assigned to Sam',3)
    ask('RF-00004',1)
    expect(t.locator('#matches')).to_contain_text('Duplicate charge')
    ask('Show overdue refunds over ₹500',2)
    t.click('[data-match="2"]')
    expect(t.locator('#caseSnapshot')).to_contain_text('PRIVATE-DO-NOT-INCLUDE')
    expect(t.locator('#caseSnapshot')).to_contain_text('RF-00004')
    assert 'PRIVATE' not in t.input_value('#draft')
    expect(t.locator('#caseSnapshot')).to_contain_text('Suggested topic · Refund')
    t.click('#rewrite')
    expect(t.locator('#draft')).to_have_value('Test rewrite')
    assert 'PRIVATE' not in t.evaluate('window.lastPrompt')
    t.click('#restore')
    t.click('#policyPanel summary')
    t.fill('[name=paid]','800')
    t.fill('[name=refunded]','200')
    t.fill('[name=limit]','500')
    t.select_option('[name=intent]','yes')
    t.check('[name=identity]')
    t.click('#policyForm button')
    expect(t.locator('#recommendation')).to_contain_text('Needs approval')
    t.check('[name=supervisor]')
    expect(t.locator('#recommendation')).to_be_hidden()
    t.click('#policyForm button')
    expect(t.locator('#recommendation')).to_contain_text('Eligible for review')
    t.fill('[name=refunded]','200.01')
    t.click('#policyForm button')
    expect(t.locator('#recommendation')).to_contain_text('Over balance')
    t.select_option('#draftLang',index=1)
    assert 'राशि' in t.input_value('#draft')
    t.click('#backResults')
    t.click('[data-match="3"]')
    expect(t.locator('#caseSnapshot')).to_contain_text('Withdrawal')
    t.click('#policyPanel summary')
    t.select_option('[name=intent]','yes')
    for name,value in [('paid','5000'),('refunded','0'),('limit','5000')]:
        t.fill('[name='+name+']',value)
    t.click('#policyForm button')
    expect(t.locator('#recommendation')).to_contain_text('Possible withdrawal')
    for width in [320,390,800,1024]:
        t.set_viewport_size({'width':width,'height':750})
        assert t.evaluate('document.body.scrollWidth')<=width,width
        assert t.locator('#helper').evaluate('e=>e.scrollWidth<=e.clientWidth'),width
    t.click('#helperClose')
    t.click('#rows button')
    t.fill('[name=note]','Unsent work')
    t.click('#analyze')
    t.click('#helperClose')
    expect(t.locator('[name=note]')).to_have_value('Unsent work')
    assert not errors,errors
    assert not [s for s in sent if 'PRIVATE' in s or 'inference' in s or 'infer' in s]
    print('Assistant search, topics, duplicate detection, notes, SLA, policy, drafts and widths passed')
