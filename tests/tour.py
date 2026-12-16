from playwright.sync_api import sync_playwright,expect
import sys
base=sys.argv[1].rstrip('/')
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 p=b.new_page(ignore_https_errors=True,viewport=dict(width=1440,height=940))
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.set_default_timeout(6000)
 p.goto(base+'/?demo=1',wait_until='domcontentloaded')
 expect(p.locator('#showCase')).to_be_enabled()
 p.click('#showCase')
 expect(p.locator('#caseSnapshot')).to_contain_text('Overlapping requests')
 p.click('#editCase')
 p.click('#routing button')
 assert p.input_value('[name=owner]')
 p.click('#close')
 p.click('#trySelector')
 expect(p.locator('#modelAction')).to_contain_text('Eligible')
 p.click('[data-utterance="Refund my newer order."]')
 expect(p.locator('#modelAction')).to_contain_text('approval')
 p.uncheck('#sampleVerified')
 expect(p.locator('#modelAction')).to_contain_text('Verify')
 p.get_by_text('Conflicting cues').click()
 expect(p.locator('#modelAction')).to_contain_text('Clarify')
 for width in (320,390,768,1440):
  p.set_viewport_size(dict(width=width,height=800))
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth && experiment.scrollWidth<=experiment.clientWidth'),width
 p.click('#closeExperiment')
 p.goto(base+'/',wait_until='domcontentloaded')
 expect(p.locator('#badge')).to_have_text('0')
 assert not errors,errors
 print('Demo isolation, routing, policy switches and responsive layout passed')
