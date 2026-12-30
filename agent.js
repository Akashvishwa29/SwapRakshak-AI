// Local nearest-example classifier over character trigrams, plus safety overrides.
const examples={
 'Power outage':'bijli chali gayi|light nahi aa rahi|power cut|station band hai|batti gul hai|supply nahi hai|बिजली चली गई|बत्ती गुल|लाइट नहीं है|बिजली नहीं आ रही|power outage|no power',
 'Network loss':'net nahi chal raha|network down|internet nahi hai|offline|signal nahi mil raha|डेटा नहीं आ रहा|नेटवर्क नहीं है|इंटरनेट बंद|कनेक्शन टूट गया|network loss|no connection',
 'Charger failure':'charger kharab hai|charger kaam nahi kar raha|charge nahi ho rahi|charging band hai|चार्जर काम नहीं कर रहे|चार्ज नहीं हो रही|चार्जिंग बंद|मशीन खराब|charger failure|not charging|charger not working',
 'Battery shortage':'battery khatam|battery nahi hai|charged battery available nahi|battery shortage|no batteries left|stock khatam|बैटरी खत्म|बैटरी नहीं है|स्टॉक नहीं है',
 'Demand surge':'drivers ki line lagi hai|bahut bheed hai|queue lambi hai|demand surge|long queue|लाइन लगी है|भीड़ है|ड्राइवर इंतजार कर रहे हैं'
}
const normalize=t=>t.normalize('NFC').toLowerCase().replace(/nhi|nai\b|nahin/g,'nahi').replace(/[^\p{L}\p{N}\p{M}]+/gu,' ').trim()
function grams(t){let x=' '+normalize(t)+' ',out=new Set();for(let j=2;j<x.length;j++)out.add(x.slice(j-2,j+1));return out}
const train=Object.entries(examples).flatMap(([label,list])=>list.split('|').map(t=>[label,grams(t)]))
function classify(t){
 let x=normalize(t),g=grams(t),scores={}
 for(let [k,ref] of train){
 let overlap=0;for(let a of ref)if(g.has(a))overlap++
 scores[k]=Math.max(scores[k]||0,overlap/Math.sqrt(g.size*ref.size))
 }
 let [first,second]=Object.keys(scores).sort((a,b)=>scores[b]-scores[a])
 let label=scores[first]>=.32&&scores[first]-scores[second]>.04?first:'Unclear'
 if(/smoke|sparks?|burning|fire\b|overheat|swollen|dhua|dhuw|aag\b|chingari|jalne ki|धुआ|धुँ|चिंगारी|आग|जलने|फूल गई/.test(x))label='Safety alert'
 else if(/charger.{0,30}(kaam nahi|band|kharab)|चार्जर.{0,30}(काम नहीं|बंद|खराब)/.test(x))label='Charger failure'
 let m=x.match(/(\d+|ek|do|teen|char|एक|दो|तीन|चार)\s*(?:chargers?|चार्जर)/)
 return {label,count:m?Number(({ek:1,do:2,teen:3,char:4,एक:1,दो:2,तीन:3,चार:4})[m[1]]||m[1]):null,queue:/queue|bheed|line lagi|लाइन|भीड़/.test(x)}
}
const advice={
 'Network loss':'Dashboard ka connection status check karein. Offline readings par bharosa na karein. Refresh se naya heartbeat maangein.',
 'Power outage':'Dashboard par supply status dekhein. Electrical panel na kholein. Technician ko escalate karein.',
 'Charger failure':'Unavailable slot IDs note karein. Affected slots use na karein. Technician ko alert bhejein.',
 'Battery shortage':'Ready stock aur charging count check karein. Stock aane tak naye swaps promise na karein.',
 'Demand surge':'Queue aur ready stock compare karein. Operations team ko extra demand batayein.',
 'Unclear':'Kaunsi dikkat hai? Power, network, charger, battery stock ya queue select karein.',
 'Safety alert':'Checks rok dein. Equipment se door rahein aur site emergency procedure follow karein. Safety team ko turant inform karein.'
}
function inspect(s,capacity){
 if(s.fault==='Network loss')return {signal:'Network loss',facts:'Heartbeat missing · Other readings unavailable'}
 let n=capacity(s)
 return {signal:!n?'Power outage':n<8?'Charger failure':!s.ready?'Battery shortage':s.queue>=8?'Demand surge':'Normal',
 facts:'Heartbeat OK · '+n+'/8 slots online · '+s.ready+' ready · '+s.queue+' waiting'}
}
function install(db,sim,active,record,techs,recommendations){
 db.exec('CREATE TABLE IF NOT EXISTS agents(id INTEGER PRIMARY KEY,state TEXT)')
 const get=id=>JSON.parse(db.prepare('SELECT state FROM agents WHERE id=?').get(id)?.state||'null')
 const save=a=>db.prepare('INSERT OR REPLACE INTO agents VALUES(?,?)').run(a.id,JSON.stringify(a))
 function event(a,tool,msg){a.steps.unshift({time:new Date().toISOString(),tool,msg});a.steps.length=Math.min(80,a.steps.length)}
 function begin(c,text){
 let old=get(c.id),intent=classify(text)
 if(old?.hazard)intent.label='Safety alert'
 let a={id:c.id,steps:old?.steps||[],intent,hazard:intent.label==='Safety alert',phase:'Inspecting'}
 event(a,'Complaint classified',intent.label+(intent.count?' · '+intent.count+' reported slots':'')+(intent.queue?' · Queue mentioned':''))
 if(a.hazard){
 db.prepare("UPDATE incidents SET priority='Critical' WHERE id=?").run(c.id)
 a.advice=advice['Safety alert'];event(a,'Safety hold','Critical priority · Automatic closure blocked')
 }
 save(a)
 }
 function dispatch(a,c){
 let best=recommendations(c)[0],tech=best?.name
 if(c.tech)event(a,'Escalation','Already assigned to '+c.tech)
 else if(tech){c.tech=tech;record(c,'Assigned','Agent assigned '+tech);event(a,'Dispatch',tech+' · '+best.required+' · '+best.eta+' min ETA')}
 else event(a,'Dispatch','No free technician · Retry later')
 a.phase=tech||c.tech?'Escalated':'Awaiting technician'
 }
 function step(){
 for(let c of active()){
 let a=get(c.id)
 if(!a){begin(c,c.summary);continue}
 if(a.phase==='Inspecting'){
 a.obs=inspect(sim.snapshot().stations[c.station],sim.capacity)
 event(a,'Telemetry read',a.obs.facts);a.phase='Diagnosing'
 }else if(a.phase==='Diagnosing'){
 const x=a.obs.signal,r=a.intent.label
 a.mismatch=!a.hazard&&r!=='Unclear'&&x!==r
 a.cause=a.hazard?'Safety alert':x==='Normal'?'Unclear':x
 a.advice=advice[a.cause]
 a.phase=a.hazard?'Safety hold':a.mismatch||a.cause==='Unclear'?'Needs clarification':'Guided checks'
 event(a,'Evidence comparison',a.mismatch?'Report differs from telemetry · confirm symptom':a.cause)
 event(a,'Guidance',a.advice)
 if(a.hazard&&!c.tech){dispatch(a,c);a.phase='Safety hold'}
 }else continue
 save(a)
 }}
 function action(c,op,value){
 let a=get(c.id)
 if(!a)throw Error('Wait for intake')
 if(op==='clarify'){
 if(!examples[value]||!Object.hasOwn(examples,value))throw Error('Unknown symptom')
 record(c,c.stage,'Symptom confirmed · '+value)
 return begin(c,value)
 }
 if(op==='refresh'){
 event(a,'Recheck requested','Reading simulator again');a.phase='Inspecting';a.obs=null;a.cause=null;a.mismatch=false
 }else if(op==='escalate'){const phase=a.phase;dispatch(a,c);if(['Inspecting','Diagnosing'].includes(phase))a.phase=phase}
 else if(op==='release'){
 if(!a.hazard||c.stage!=='Repairing'||!value?.trim()||value.length>500)throw Error('Start repair and enter simulation review notes.')
 record(c,c.stage,'Simulated safety review · '+value)
 a.hazard=false;a.phase='Reviewed';a.advice='Repair verification required.';event(a,'Simulated review','Safety hold released by demo operator')
 }else throw Error('Invalid agent action')
 save(a)
 }
 return {get,begin,step,action}
}
module.exports={install,classify}
