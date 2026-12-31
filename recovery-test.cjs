const {chromium,webkit,devices}=require('playwright'),assert=require('node:assert/strict')
const url=process.argv[2]||'http://127.0.0.1:18765/'
async function run(engine,device){
 const b=await engine.launch(engine===chromium?{channel:'chrome'}:{})
 const page=await b.newPage(device?devices[device]:{viewport:{width:1366,height:830}})
 const label=device||'Desktop',errors=[]
 page.setDefaultTimeout(16000)
 page.on('pageerror',e=>errors.push(e.message))
 page.on('dialog',d=>{errors.push(d.message());d.accept()})
 const el=id=>page.locator('#'+id),tap=id=>device?el(id).tap():el(id).click(),wait=(id,t)=>el(id).filter({hasText:t}).waitFor()
 const role=async name=>{await page.locator('a[href="./'+name+'.html"]').click();await page.locator('#form:not([inert])').waitFor()}
 const home=async()=>{await page.locator('header a').click();await el('cases').waitFor()}
 const fit=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
 try{
 await page.goto(url,{timeout:40000});await el('cases').waitFor()
 await tap('pause');await wait('pause','Resume')
 await tap('judge');await wait('frames','Verified · Closed');assert.equal(await page.locator('#frames li').count(),6)
 await wait('mttr','Awaiting');await wait('desk','3 active');await fit();await tap('closeTour')
 console.log(label,'isolated replay passed')
 await el('station').selectOption('0');await el('fault').selectOption('Pack not charging');await tap('inject')
 await wait('checks','BAT-001-01');await wait('checks','90/100')
 await role('partner');await el('text').fill('एक बैटरी चार्ज नहीं हो रही है');await tap('submit');await wait('notice','Saved')
 await tap('checkYes');await wait('checks','C01');await tap('checkYes');await wait('live','Assigned');await fit()
 await home();await wait('actions','Automatic escalation')
 await role('driver');await wait('alerts','Pack not charging');await fit();await home()
 await role('technician');await tap('summary');await page.waitForFunction(()=>document.querySelector('#draft').value.includes('BAT-001-01'))
 await tap('start');await wait('live','Repairing')
 const png=await el('live').screenshot()
 await el('photo').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:png})
 await el('notes').fill('Test failure');await tap('reportFix');await wait('live','Verifying');await tap('resume')
 await wait('live','Reopened');await page.locator('#proof img').waitFor();await tap('start')
 await tap('clear');await wait('live','No active fault');await el('notes').fill('Simulated pack released')
 await tap('reportFix');await wait('proof','Closed');await wait('history','C01 charging progress PASS');await page.reload();await wait('proof','BAT-001-01')
 assert(await page.locator('#proof img').evaluate(x=>x.naturalWidth>0));await fit()
 await home();await wait('durations','1 verified · 1 reopened');await wait('mttr',/[0-9]+ s/)
 await role('driver');await wait('alerts','Service verified');await home()
 await el('station').selectOption('5');await wait('checks','90/100');await tap('checkNo');await wait('actions','Automatic escalation')
 assert.deepEqual(errors,[]);console.log(label,'PASS pack, confidence, guided checks, escalation, driver alerts, proof, reopen, MTTR')
 }catch(e){console.error(label,page.url(),errors,(await el('notice').textContent({timeout:500}).catch(()=>''))?.slice(0,100),e.message.slice(0,260),e.stack.split('\n').filter(s=>s.includes('recovery-test')).slice(-2));process.exitCode=1}
 finally{await b.close()}
}
Promise.all([run(chromium),run(chromium,'Pixel 7'),run(webkit,'iPhone 15')])
