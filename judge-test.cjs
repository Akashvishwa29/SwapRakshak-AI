const {chromium,devices}=require('playwright'),assert=require('assert/strict')
const url=process.argv[2]||'http://127.0.0.1:18765/'
async function run(b,w){
 const p=await b.newPage({...w<600?devices['Pixel 7']:{},viewport:{width:w,height:850}})
 p.setDefaultTimeout(8500)
 const log=(...a)=>console.log(w,...a)
 const errors=[];p.on('pageerror',e=>errors.push(e.message))
 p.on('dialog',d=>{if(!d.message().startsWith('Archive active cases'))errors.push(d.message());d.accept()})
 const el=id=>p.locator('#'+id),click=id=>w<600?el(id).tap():el(id).click(),fill=(id,v)=>el(id).fill(v),sel=(id,v)=>el(id).selectOption(String(v)),txt=id=>el(id).innerText(),wait=(id,t)=>el(id).filter({hasText:t}).first().waitFor()
 async function layout(name){
 const x=await p.evaluate(()=>[innerWidth,document.documentElement.scrollWidth,...Array.from(document.querySelectorAll('body *')).filter(e=>e.getBoundingClientRect().right>innerWidth+2&&!e.closest('.scroll')).slice(0,6).map(e=>e.id||e.className||e.tagName)])
 assert.equal(x[0],x[1],name+' horizontal overflow');log(name,x[0])
 }
 const home=async()=>{await p.locator('header a').first().click();await el('cases').waitFor()}
 const go=async name=>{await p.locator('a[href="./'+name+'.html"]').click();await p.locator('#form:not([inert])').waitFor()}
 try{
 await p.goto(url,{timeout:30000});await el('cases').waitFor();await layout('home')
 assert.equal(await p.locator('#station option').count(),25)
 await click('pause');await wait('pause','Resume');await sel('speed','60×');await sel('speed','10×');await click('pause');await wait('pause','Pause')
 await go('lab');await click('baseline');await wait('result','391.5');await layout('lab')
 await fill('count','101');await click('run');await wait('notice','100');await fill('count','32');await click('run');await wait('result','T+')
 await home();await go('driver');await fill('range','0');await click('find');await wait('result','No suitable')
 await fill('range','10');await click('find');await p.locator('[id^=book]').first().waitFor();await layout('driver');await fill('range','0');assert.equal(await p.locator('[id^=book]:visible').count(),0)
 await fill('range','10');await click('find');await p.locator('[id^=book]').first().click();await wait('live','Reserved at')
 await home();await go('partner');await click('sample');await sel('priority','High');await click('submit');await wait('notice','Saved');await layout('partner')
 await home();await wait('actions','Complaint classified');await click('refresh');await wait('actions','Recheck');await click('dispatchAll');await wait('dispatchInfo','All active')
 await go('technician');await click('summary');await p.waitForFunction(()=>document.getElementById('draft').value);assert.match(await el('draft').inputValue(),/5 of 8/);await layout('tech')
 await click('start');await fill('notes','test premature');await click('reportFix');await wait('live','Reopened')
 await click('start');await wait('live','Repairing');await click('summary');await p.waitForFunction(()=>document.getElementById('draft').value);await click('clear');await wait('live','No active fault');assert.equal(await el('draft').inputValue(),'')
 await fill('notes','test corrected');await click('reportFix');await wait('history','Closed')
 await home();await sel('station',2);await sel('fault','Demand surge');await click('inject');await wait('desk','Demand surge');await click('auto');await click('route');await sel('filter','Selected station');log('route', (await txt('trips')).slice(0,65),await txt('estimate'))
 await click('fix');await p.locator('#inject:enabled').waitFor();await click('reset');await wait('dispatchInfo','proposed');await sel('station',3);await fill('complaint','smoke and fire');await click('report');await wait('agentPhase','Safety hold');await click('start');await fill('review','simulated review complete');await click('release');await wait('actions','hold released');await layout('safety')
 await p.locator('details:has(#directory) > summary').click();await click('directory0');assert.equal(await el('station').inputValue(),'0')
 await click('map1');assert.equal(await el('station').inputValue(),'1')
 await click('pause');await wait('pause','Resume')
 await go('partner');assert.equal(await el('station').inputValue(),'1');await click('resume');await el('resume').waitFor({state:'hidden'})
 await fill('text','bijli chali gayi');await click('submit');await wait('notice','Saved')
 await home();await wait('summary','Power outage');await wait('agentPhase','Needs clarification');await sel('symptom','Power outage');await click('clarify');await wait('desk','Symptom confirmed')
 await click('assign');await el('start').waitFor();await sel('station',4)
 for(const f of ['Power outage','Network loss','Battery shortage','Charger failure']){
  await sel('fault',f);await click('inject');await p.locator('#fix:enabled').waitFor()
  await click('fix');await p.locator('#inject:enabled').waitFor()
 }
 await click('escalate');await wait('actions',/Dispatch|Escalation/)
 await p.reload();await el('cases').waitFor();assert.equal(await el('station').inputValue(),'4')
 assert.deepEqual(errors,[]);log('PASS')
 }catch(e){log('FAIL',p.url(),e.message.slice(0,350),e.stack.split('\n').slice(-3));process.exitCode=1}
 finally{await p.close()}
}
;(async()=>{const b=await chromium.launch({channel:'chrome'});try{await Promise.all([360,1440].map(w=>run(b,w)))}finally{await b.close()}})()
