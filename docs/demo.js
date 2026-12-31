(()=>{
const factories={},cache={}
function require(name){if(!cache[name]){let m={exports:{}};factories[name](m);cache[name]=m.exports}return cache[name]}
factories["./planner"]=function(module){
const positions=[[15,19],[28,25],[35,12],[51,15],[70,20],[89,23],[20,37],[38,36],[52,29],[68,39],[82,36],[10,56],[26,51],[48,47],[59,55],[91,50],[20,68],[36,63],[48,73],[65,68],[80,62],[24,81],[35,90],[66,82],[75,91]]
const homes=[13,5,12,20,1,21,23,8]
const skills=['battery charger power safety','power network','battery charger network','charger safety','battery power charger','network safety','power safety','network charger']
function distance(a,b){
 const [x,y]=positions[a],[u,v]=positions[b]
 return Math.round(Math.hypot(.45*(x-u),.4*(y-v))*10)/10
}
function skill(s,c){
 if(s.hold)return 'safety'
 if(c.priority==='Critical'&&s.fault!=='Power outage')return 'safety'
 return {'Pack not charging':'battery','Power outage':'power','Charger failure':'charger','Network loss':'network'}[s.fault||s.reported||c.summary]||'general'
}
function rank(n,c,cases,techs){
 const required=skill(n.stations[c.station],c)
 return techs.map((name,k)=>{
 const km=distance(homes[k],c.station)
 return {name,k,required,km,eta:4+Math.ceil(2*km),qualified:required==='general'||skills[k].includes(required),busy:cases.some(x=>x.tech===name)}
 }).filter(x=>x.qualified&&!x.busy).sort((a,b)=>a.eta-b.eta)
}
// Solve simultaneous dispatch over subsets of the eight available technicians.
function dispatch(n,cases,techs){
 let plans=new Map([[0,{score:0,items:[]}]])
 for(let c of cases.filter(c=>!c.tech)){
 const opts=rank(n,c,cases,techs),s=n.stations[c.station]
 const weight={Critical:10000000,High:100000,Normal:1000}[c.priority]
 const next=new Map(plans)
 for(let [mask,p] of plans)for(let t of opts){
 const bit=1<<t.k
 if(mask&bit)continue
 const score=p.score+weight+Math.min(60,s.queue)*2-t.eta
 if(score>(next.get(mask|bit)?.score??-Infinity))next.set(mask|bit,{score,items:[...p.items,{id:c.id,...t}]})
 }
 plans=next
 }
 return [...plans.values()].sort((a,b)=>b.score-a.score)[0].items
}
function forecast(s,held=0){
 const lost=s.fault==='Network loss',down=s.fault==='Power outage'
 const interval=s.fault==='Demand surge'?30:270
 const jobs=s.jobs.slice(0,down?0:s.fault==='Charger failure'?5:8).slice(s.pack?1:0)
 let stock=s.ready-s.queue-held,low=stock,eta=stock<=0?0:null
 // Project committed inventory after expected arrivals and scheduled completions.
 const points=jobs.filter(t=>t<=3600).map(t=>[t,1])
 for(let t=s.next;t<=3600;t+=interval)points.push([t,-1])
 points.sort((a,b)=>a[0]-b[0]||b[1]-a[1])
 for(let [t,d] of points){stock+=d;if(t<=1200)low=Math.min(low,stock);if(eta===null&&stock<=0)eta=Math.ceil(t/60)}
 return {held,eta:lost||down?null:eta,unavailable:!!s.hold||lost||down,rate:Math.round(3600/interval),
 slots:s.hold||s.fault?0:Math.max(0,Math.min(low-2,8-s.queue-held)),soon:jobs.filter(t=>t<=1200).length}
}
function overview(n){
 const held=n.stations.map(()=>0)
 for(let r of n.flow.trips)held[r.to]+=r.count
 return n.stations.map(s=>forecast(s,held[s.i]))
}
function route(n,log,force=false){
 function notify(r,status){
  if(!r.ticket)return
  const f=n.flow
  f.notices=[{ticket:r.ticket,to:r.to,at:n.elapsed,status},...(f.notices||[])].slice(0,40)
 }
 let {stations,flow:f,elapsed}=n
 if(!force&&elapsed%30&&!f.trips.some(r=>r.due<=elapsed||stations[r.to].fault||stations[r.to].hold))return
 let keep=[]
 for(let r of f.trips){
 const dest=stations[r.to]
 if(dest.fault||dest.hold){
 notify(r,'Destination disrupted. Reservation cancelled. Choose another station.')
 stations[r.from].queue+=r.count;f.cancelled+=r.count
 log(r.from,'Route cancelled · '+r.count+' returned to dispatch queue',true)
 }else keep.push(r)
 }
 // Revalidate reservations against actual arrivals, without silently moving drivers.
 const available=stations.map(s=>forecast(s).slots)
 f.trips=[]
 for(let r of keep.sort((a,b)=>a.due-b.due)){
 const retained=Math.min(available[r.to],r.count)
 if(retained<r.count){
 notify(r,'Capacity fell. Reservation released. Check other stations.')
 const delta=r.count-retained
 stations[r.from].queue+=delta;f.cancelled+=delta
 log(r.from,delta+' reservations released · receiving capacity fell',true)
 }
 available[r.to]-=retained
 if(retained&&elapsed>=r.due){
 notify(r,'Arrived at destination. Joined the swap queue.')
 stations[r.to].queue+=retained;f.arrived+=retained
 log(r.to,retained+' redirected drivers joined queue')
 }else if(retained)f.trips.push({...r,count:retained})
 }
 if(!force&&(!f.auto||elapsed%30))return
 const targets=overview(n)
 f.unplaced=0
 for(let s of [...stations].sort((a,b)=>b.queue-a.queue)){
 let need=Math.max(0,s.queue-(targets[s.i].unavailable?0:Math.min(4,Math.max(0,s.ready-targets[s.i].held-2))))
 if(!need)continue
 while(need){
 const options=stations.filter(d=>d.i!==s.i&&targets[d.i].slots>0&&distance(s.i,d.i)<=10)
 const cost=d=>distance(s.i,d.i)*3+(d.queue+targets[d.i].held)*1.5
 const d=options.sort((a,b)=>cost(a)-cost(b))[0]
 if(!d)break
 let t=targets[d.i],km=distance(s.i,d.i),due=elapsed+Math.ceil(km*120)
 let trip=f.trips.find(r=>!r.ticket&&r.from===s.i&&r.to===d.i&&r.due===due)
 if(!trip){trip={from:s.i,to:d.i,km,due,count:0};f.trips.push(trip)}
 trip.count++;s.queue--;t.held++;t.slots--;need--;f.sent++
 }
 f.unplaced+=need
 }
 for(let r of f.trips)if(r.due-Math.ceil(r.km*120)===elapsed&&!r.logged){
 log(r.from,r.count+' redirected to BS-'+String(r.to+1).padStart(3,'0')+' · '+r.km+' km',true);r.logged=true
 }
}
function fresh(){return {auto:true,trips:[],sent:0,arrived:0,cancelled:0,unplaced:0}}
module.exports={fresh,route,dispatch,rank,forecast,overview}
module.exports.distance=distance

}
factories["./model"]=function(module){
const planner=require("./planner")
let flow=planner.fresh()
let seed=17,rand=()=>((seed=seed*16807%2147483647)/2147483647)
let stations,selected,elapsed,events,paused,total
const time=()=>new Date((elapsed+32400)*1000).toISOString().slice(11,19)
function log(i,msg,type=false){events.unshift({i,msg,type,t:time()});events.length=Math.min(events.length,500)}
function reset(){
flow=planner.fresh();seed=42;elapsed=total=0;paused=false;events=[]
stations=Array.from({length:25}, (_,i)=>({i,ready:9+Math.floor(rand()*10),queue:0,next:1+Math.floor(rand()*240),jobs:[],fault:''}))
stations.forEach(s=>refill(s))
apply(5,'Power outage');apply(12,'Network loss');apply(13,'Charger failure')
speed=10}
function capacity(s){return s.fault==='Power outage'?0:s.fault==='Charger failure'?5:8}
function status(s){return s.fault==='Network loss'?'Unknown':!capacity(s)?'Offline':s.fault||!s.ready?'Degraded':'Online'}
function refill(s){while(s.jobs.length<8&&s.jobs.length+s.ready<20)s.jobs.push(1200+Math.floor(rand()*1200))}
function apply(i,f){let s=stations[i];let old=s.fault;s.fault=f
s.pack=f==='Pack not charging'?'BAT-'+String(i+1).padStart(3,'0')+'-01':null
if(s.pack){s.packTest={id:s.pack,seconds:0,complete:false};if(!s.jobs.length&&s.ready>=20)s.ready--;refill(s)}
if(f==='Battery shortage')s.ready=0
if(f==='Demand surge')s.queue+=18
log(i,f||old+' cleared in simulator',true)}
function tick(){
elapsed++
for(let s of stations){
let n=capacity(s)
if(--s.next<=0){s.queue++;s.next=s.fault==='Demand surge'?30:150+Math.floor(rand()*240)}
if(s.packTest&&!s.packTest.complete&&!s.pack&&n&&s.jobs.length&&!s.hold){
 s.packTest.seconds++
 if(s.jobs[0]<=1)s.packTest.complete=true
}
for(let j=Math.min(n,s.jobs.length)-1;j>=0;j--)if(!(s.pack&&j===0)&&--s.jobs[j]<=0){s.jobs.splice(j,1);s.ready++;if(s.fault!=='Network loss')log(s.i,'Battery fully charged')}
if(!s.hold&&n&&s.ready&&s.queue&&elapsed%30===0){s.ready--;s.queue--;total++;if(s.fault!=='Network loss')log(s.i,'Swap completed · '+s.ready+' batteries ready')}
refill(s)
}}
let speed
const snapshot=()=>({stations,elapsed,events,paused,total,speed,seed,flow})
function load(data){({stations,elapsed,events,paused,total,speed,seed,flow}=data);flow??=planner.fresh()}
module.exports={snapshot,load,apply,reset,log,tick,capacity}

}
factories["./agent"]=function(module){
// Local nearest-example classifier over character trigrams, plus safety overrides.
const examples={
 'Pack not charging':'pack not charging|battery not charging|one battery will not charge|battery charge nahi ho rahi|बैटरी चार्ज नहीं हो रही|एक बैटरी चार्ज नहीं हो रही है',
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
 else if(/(?:battery|pack|बैटरी|पैक).{0,22}(?:not charging|won.t charge|will not charge|charge nahi|चार्ज नहीं)/.test(x)&&!/charger|चार्जर/.test(x))label='Pack not charging'
 else if(/charger.{0,30}(kaam nahi|band|kharab)|चार्जर.{0,30}(काम नहीं|बंद|खराब)/.test(x))label='Charger failure'
 let m=x.match(/(\d+|ek|do|teen|char|एक|दो|तीन|चार)\s*(?:chargers?|चार्जर)/)
 return {label,count:m?Number(({ek:1,do:2,teen:3,char:4,एक:1,दो:2,तीन:3,चार:4})[m[1]]||m[1]):null,queue:/queue|bheed|line lagi|लाइन|भीड़/.test(x)}
}
const advice={
 'Pack not charging':'Dashboard par battery ID aur charge progress dekhein. Pack ko touch ya swap na karein. Technician se review karayein.',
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
 if(s.pack)return {signal:'Pack not charging',facts:s.pack+' · C01 charge stalled · 8/8 channels online · other packs unaffected'}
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
 const station=sim.snapshot().stations[c.station]
 if(station)station.reported=intent.label
 let a={revision:(old?.revision||0)+1,id:c.id,steps:old?.steps||[],intent,hazard:intent.label==='Safety alert',phase:'Inspecting'}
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
 if(!a.revision){a.revision=1;a.phase='Inspecting'}
 if(a.retry){
  if(c.tech||recommendations(c).length){dispatch(a,c);a.retry=false;if(a.hazard)a.phase='Safety hold';save(a)}
  continue
 }
 if(a.phase==='Inspecting'){
 a.obs=inspect(sim.snapshot().stations[c.station],sim.capacity)
 event(a,'Telemetry read',a.obs.facts);a.phase='Diagnosing'
 }else if(a.phase==='Diagnosing'){
 const x=a.obs.signal,r=a.intent.label
 const countMismatch=x==='Charger failure'&&a.intent.count!=null&&a.intent.count!==8-sim.capacity(sim.snapshot().stations[c.station])
 a.mismatch=!a.hazard&&r!=='Unclear'&&(x!==r||countMismatch)
 a.confidence=a.hazard?null:x==='Normal'?20:a.mismatch?35:r==='Unclear'?60:90
 a.reason=a.hazard?'Safety override. No partner checks permitted.':countMismatch?'Reported charger count differs from the dashboard.':a.mismatch?'Report suggests '+r+' but telemetry shows '+x+'.':x==='Normal'?'No current telemetry confirms '+r+'. Check the dashboard with the partner.':r==='Unclear'?'Telemetry alone suggests '+x+'.':'Report and dashboard agree on '+x+'.'
 a.question=a.hazard||c.tech?null:'Can you read the station status on the dashboard?'
 a.round=1
 event(a,'Diagnosis evidence',a.reason)
 a.cause=a.hazard?'Safety alert':x==='Normal'&&r==='Pack not charging'?r:x==='Normal'?'Unclear':x
 a.advice=advice[a.cause]
 a.phase=a.hazard?'Safety hold':a.mismatch||a.cause==='Unclear'?'Needs clarification':'Guided checks'
 event(a,'Evidence comparison',a.mismatch?'Report differs from telemetry · confirm symptom':a.cause)
 event(a,'Guidance',a.advice)
 if(a.hazard&&!c.tech){dispatch(a,c);a.retry=!c.tech;a.phase='Safety hold'}
 }else continue
 save(a)
 }}
 function action(c,op,value){
 let a=get(c.id)
 if(!a)throw Error('Wait for intake')
 if(op==='answer'){
  if(a.hazard||!a.question||c.tech||!['Open','Reopened'].includes(c.stage)||value?.round!==a.round||value?.revision!==a.revision||typeof value.yes!=='boolean')throw Error('Check has changed. Refresh this case.')
  const msg=a.question+' '+(value.yes?'Yes':'No')
  event(a,'Partner check',msg);record(c,c.stage,msg)
  if(a.round===1&&value.yes){
   const signal=inspect(sim.snapshot().stations[c.station],sim.capacity)
   a.question=({
    'Pack not charging':'Does the dashboard still show '+signal.facts.split(' · ')[0]+' stalled on C01?',
    'Charger failure':'Does the dashboard still show unavailable charger channels?',
    'Power outage':'Does the dashboard still show missing power?',
    'Network loss':'Is the heartbeat still missing?',
    'Battery shortage':'Is ready stock still zero?',
    'Demand surge':'Is the queue still above normal?'
   })[signal.signal]||'Is the reported issue still present?'
   a.round=2;a.phase='Partner check'
  }else{
   const s=sim.snapshot().stations[c.station]
   const why=a.round===1?'Status unavailable':value.yes?'Fault persists':s.fault?'Alarm still active':'Independent verification required'
   a.question=null
   event(a,'Automatic escalation',why)
   dispatch(a,c);a.retry=!c.tech
  }
  return save(a)
 }
 if(op==='clarify'){
 if(!examples[value]||!Object.hasOwn(examples,value))throw Error('Unknown symptom')
 record(c,c.stage,'Symptom confirmed · '+value)
 return begin(c,value)
 }
 if(op==='refresh'){
 a.revision=(a.revision||0)+1;a.question=null;a.confidence=null;a.reason=null;a.retry=false;event(a,'Recheck requested','Reading simulator again');a.phase='Inspecting';a.obs=null;a.cause=null;a.mismatch=false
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

}
factories["./compare"]=function(module){
// Paired fixed-cohort trial. No future arrivals or repairs. Each virtual station
// serves at most two drivers per minute using inventory + already scheduled jobs.
const p=require('./planner')
function compare(snapshot,from,count=24){
 const n=structuredClone(snapshot)
 n.flow=p.fresh()
 for(let s of n.stations)s.queue+=snapshot.flow.trips.filter(r=>r.to===s.i).reduce((a,r)=>a+r.count,0)
 const s=n.stations[from];s.fault='Power outage';s.queue=count
 const choices=n.stations.filter(d=>!d.fault&&!d.hold&&p.distance(from,d.i)<=10).sort((a,b)=>p.distance(from,a.i)-p.distance(from,b.i))
 const trial=mode=>{
 const slots=p.overview(n).map(x=>x.slots)
 const routes=[]
 for(let j=0;j<count;j++){
 const cost=d=>3*p.distance(from,d.i)+1.5*(d.queue+routes.filter(r=>r.to===d.i).length)
 const d=mode==='Nearest'?choices[0]:mode==='Capacity-aware'?choices.filter(x=>slots[x.i]>0).sort((a,b)=>cost(a)-cost(b))[0]:null
 if(d){slots[d.i]--;routes.push({to:d.i,km:p.distance(from,d.i)})}
 }
 let served=0,minutes=0,peak=0
 for(let d of choices){
 let ready=d.ready,ahead=d.queue,q=0
 const trips=routes.filter(r=>r.to===d.i)
 for(let t=30;t<=1800;t+=30){
 ready+=d.jobs.filter(v=>v<=t&&v>t-30).length
 q+=trips.filter(r=>Math.ceil(r.km*4)*30===t).length
 peak=Math.max(peak,q+ahead)
 if(ready&&ahead){ready--;ahead--}
 else if(ready&&q){ready--;q--;served++;minutes+=t/60}
 }
 }
 return {mode,served,waiting:count-served,minutes:minutes+(count-served)*30,peak,km:+routes.reduce((a,r)=>a+r.km,0).toFixed(1)}
 }
 return ['Wait','Nearest','Capacity-aware'].map(trial)
}
module.exports=compare
if(require.main===module){const m=require('./model');m.reset();console.log(JSON.stringify(compare(m.snapshot(),13),null,2))}

}
const sim=require('./model'),planner=require('./planner'),compare=require('./compare')
const predict=(function predict(s,c,{issues,stages,words,a,b}){
 if(!s.hold&&s.pack)return s.pack+' stopped charging on C01. Battery specialist review required. Case status '+c.stage+'.'
 const issue=issues.indexOf(s.hold?'Safety hold':s.fault||'No active equipment alarm')
 const stage=stages.indexOf(c.stage)
 if(issue<0||stage<0)return 'Review the current incident record.'
 const n=words.length,out=[]
 let prev=words.indexOf('<start>'),last=prev
 for(let step=0;step<50;step++){
  const rows=[issue,7+stage,12+(s.queue>=8?2:s.queue>0?1:0),15+prev,15+n+last]
  const h=a[0].map((_,j)=>Math.tanh(rows.reduce((sum,i)=>sum+a[i][j],0)/1000))
  const scores=words.map((_,j)=>h.reduce((sum,v,i)=>sum+v*b[i][j],0))
  prev=last
  last=scores.indexOf(Math.max(...scores))
  if(words[last]==='<end>')return out.join(' ')
  out.push(words[last])
 }
 throw Error('Draft unavailable. Review the readings.')
}),compact={"issues":["Power outage","Charger failure","Network loss","Battery shortage","Demand surge","Safety hold","No active equipment alarm"],"stages":["Open","Assigned","Repairing","Verifying","Reopened"],"words":["<end>","<start>","A","Demand","Drivers","No","Repair","The","a","active.","affecting","alarm","an","are","assigned.","at","battery","been","case","charger","checking","connection.","drivers.","eight","equipment","fault","for","has","hold","incident","initial","is","its","lost","more","needs","network","or","power.","queue","reached","reopened","repair.","reported","review.","risen","safety","service.","shortage.","simulator","station","station.","technician","the","this","underway.","waiting","work"],"a":[[483,-104,365,360,-88,35,-110,-185,-560,-217,260,240,412,-464,307,-377,117,-124,-124,3,149,283,-68,16,256,-403,-131,169,-50,17,749,46],[48,-832,131,365,269,-636,-169,80,516,-219,-1101,218,-80,-119,-386,406,200,-398,365,-92,-109,-294,-230,-56,-25,419,-84,646,-159,-69,93,58],[-136,-52,-278,-246,-174,989,-372,-197,-198,-48,-229,82,-552,-143,160,-582,-162,238,-494,142,-465,116,-39,234,398,57,613,-354,-74,-235,325,-36],[-321,471,-152,7,325,1029,-133,240,249,194,-91,-109,345,-137,-156,-305,87,-608,537,-162,184,237,1005,313,-596,277,-3,-184,-122,289,152,-138],[-33,8,-354,81,-203,-545,-169,-169,72,-280,239,420,-360,529,-286,754,235,-1,11,-95,338,738,-225,-244,-69,-325,45,809,289,-30,-438,6],[28,-918,290,-879,-238,-541,303,181,-706,168,384,-155,69,-136,-101,232,-12,-68,-435,-156,199,-718,-24,-393,-46,372,-10,-158,168,147,-61,-65],[-242,732,251,-593,228,-512,506,93,552,446,434,-275,-109,118,120,-49,-87,152,-73,21,-171,-466,-381,79,-216,187,-243,-241,-42,549,-197,-906],[239,277,227,259,-501,61,-40,-441,183,144,-551,-385,-200,130,-293,21,-178,-121,-553,-255,386,-111,-47,595,342,125,-144,181,631,375,284,178],[-25,-65,-88,-205,-450,-225,54,56,-142,53,-215,109,72,-200,-383,-17,-104,762,3,44,-54,-343,322,-64,-147,-65,166,468,-989,12,55,-499],[-259,-141,87,-656,476,-370,-110,-385,1,-248,-560,177,445,-207,221,-177,132,-307,-137,318,-133,794,172,-127,124,-319,302,-248,319,-106,-19,-628],[-141,-526,107,83,447,296,211,310,-86,18,601,54,-815,135,52,-16,494,-248,381,472,54,-60,-156,156,207,-103,229,-67,-35,164,653,157],[436,103,221,138,395,112,-391,462,20,15,535,-284,263,-46,92,125,-265,-153,40,-442,-36,-244,-135,68,281,-445,-122,118,281,-117,-831,296],[165,-232,160,126,62,-37,-119,120,113,-41,-7,-48,56,239,299,-107,-127,-243,-397,195,342,-128,190,160,-328,24,366,304,224,-150,238,-369],[117,-32,-144,-381,75,61,74,6,-203,168,-215,166,-398,-141,14,-206,181,-305,375,-430,-127,-95,112,-111,188,-326,-426,242,-20,94,-26,61],[-12,-18,3,-50,215,105,-92,-135,60,-464,249,-157,222,-153,-686,285,35,-66,-139,215,79,-102,-448,3,-224,243,113,-353,113,59,61,231],[29,186,12,76,-7,-22,-101,56,-111,87,141,48,-37,59,-40,122,-238,-44,-259,-194,177,116,-94,-195,-385,-71,315,57,-73,60,-203,-39],[-292,-27,254,607,-833,64,351,1108,150,27,707,-73,213,-580,517,236,-71,1431,-662,-1145,-408,618,-658,591,-880,341,-1240,-565,-1289,-512,-107,531],[649,-273,119,-425,-242,-12,432,599,164,418,144,-140,-732,-797,-427,601,-277,-14,81,-657,374,373,-130,-333,306,26,123,-53,351,-397,336,-606],[278,336,-495,-60,-757,-411,41,-326,266,312,-311,-15,113,394,-79,119,191,-210,-13,-37,147,527,-170,-377,577,40,383,320,213,107,-75,-38],[-583,380,-654,-367,-387,-244,-205,-288,423,-109,137,533,-262,-151,-273,-97,468,-210,220,138,-615,-437,459,652,-45,-452,-213,92,204,-329,313,446],[69,382,558,-101,-11,-251,49,-393,300,204,400,-88,92,-490,-1,-182,-230,-117,525,268,-492,-171,-311,-496,7,-134,-624,5,324,-255,-327,-96],[-320,-460,77,-55,596,-111,291,-84,-54,92,417,126,71,-103,-81,151,-54,-224,-238,22,263,-428,-208,115,-520,-204,-237,264,280,56,37,-236],[320,-368,-844,-132,360,398,16,267,-667,-201,32,-118,-566,-219,-431,859,-449,616,-738,-738,269,515,-237,530,-770,-323,-440,849,467,-213,429,-684],[110,461,-184,-502,427,373,-493,-252,278,240,149,125,-154,-144,291,215,-169,290,519,282,-307,368,285,280,-310,355,51,-264,-134,172,-159,-340],[-21,334,403,132,18,160,18,-245,-294,67,-366,-101,-117,187,656,262,242,-142,535,-180,-253,349,306,-531,287,-7,-213,286,96,250,217,58],[-178,46,206,38,264,-87,180,-366,27,314,-144,10,-191,161,-112,137,45,65,-51,-285,4,205,-289,-487,-518,248,152,-74,366,-530,184,169],[-460,53,-143,-337,-82,-103,188,132,290,77,630,-157,177,328,591,187,-209,260,-391,110,418,-285,275,-169,308,-126,-448,87,-229,-241,-121,-111],[-249,248,-152,249,440,84,-8,-290,500,109,163,-471,110,-507,24,334,-182,485,-501,-390,43,-381,-24,152,-185,-321,-2,142,3,281,-169,305],[264,164,370,-466,27,-183,-509,574,-276,519,-33,-383,307,302,-58,-158,376,-313,234,558,168,-107,374,-5,187,-342,-331,51,-168,381,-340,328],[-129,183,-131,118,329,1,130,48,-279,-153,22,126,16,121,-77,206,-173,-167,-76,-132,0,-562,-388,146,45,-112,414,172,-146,479,-98,109],[92,175,158,18,152,-373,168,-292,205,279,-261,90,-202,271,-187,-45,275,-46,-253,-114,84,-229,-160,-203,-341,455,-11,-42,133,-334,282,166],[31,-129,191,159,-45,28,-237,39,-126,-466,-95,-43,127,-290,-153,-240,390,151,-307,43,74,-287,-302,-347,-165,142,-84,-160,6,-283,-55,335],[42,-4,21,546,-118,677,-150,279,-379,13,-93,-338,-102,-183,250,-721,-148,-546,23,-174,-42,63,-92,360,-57,-253,-204,-209,223,85,147,238],[326,-163,-59,28,-414,178,-387,-37,505,261,-210,-241,-209,448,-322,194,119,-208,-249,3,276,576,206,403,152,-6,381,307,126,142,29,153],[-364,-411,-131,-200,528,-171,219,66,-1,45,415,407,312,17,-100,6,-116,-127,-504,-33,302,-1,70,262,-451,-154,-134,221,340,79,255,-407],[498,-232,-376,-162,165,243,472,334,233,-511,57,-400,-222,259,312,206,401,304,148,207,359,-209,-255,-179,281,-33,232,-171,405,471,349,598],[174,105,381,-51,85,87,-298,-274,-212,63,-158,-196,-76,89,642,402,44,-181,260,-324,-83,14,216,-466,27,-32,-52,297,-74,278,-226,23],[-1,-179,-41,47,80,-18,199,131,-33,98,251,255,-160,-120,193,-138,-172,-63,55,-13,-85,-88,-93,-114,297,39,115,-64,-24,-93,-345,-179],[-380,-543,-356,63,-311,573,465,-272,33,-222,488,-322,344,399,-320,-227,-13,-69,426,-4,-301,463,-84,565,413,-572,454,-184,427,185,-364,-644],[-372,-589,94,69,306,-124,100,-162,-106,-46,385,190,274,-27,-87,-126,42,-239,-416,147,222,0,80,342,-354,-23,-172,251,67,263,250,-201],[370,-386,-727,122,259,-174,-265,-242,600,270,-339,-140,-88,-328,234,445,-489,-205,399,85,303,-316,387,45,7,-261,-150,210,-710,-74,-136,352],[71,-44,262,493,-293,186,-295,379,-389,-22,-240,-445,-170,240,201,-738,-135,-319,-310,-233,155,229,273,327,-59,-32,357,34,-93,-282,336,-321],[106,1361,-674,-188,-208,-47,-6,-81,-503,926,3,530,510,671,146,9,541,513,-448,1430,312,504,-66,-65,914,63,-503,167,-771,-202,-213,1],[-340,45,-12,-64,120,-525,-68,127,-138,109,546,-269,206,193,206,271,-222,237,-507,389,292,-271,281,-335,407,-226,-311,-93,-142,6,-126,-100],[300,-97,289,808,-298,488,462,-182,576,34,556,-42,178,31,645,379,-425,71,235,-234,112,-90,53,-382,35,-425,205,-9,-85,-660,-653,470],[-29,-88,-20,379,-145,196,164,589,-384,-58,-32,-88,-45,-52,343,-539,187,-290,161,-59,94,58,77,156,-75,-236,-62,-93,-202,-523,196,-171],[-120,-728,-21,1012,-10,433,-845,508,-236,-225,-38,270,-358,-535,-124,-405,577,-429,302,-59,-448,11,-70,-137,244,-46,74,-279,-4,-263,148,372],[-38,-34,-699,-232,81,225,55,81,552,-346,-447,305,-273,386,-331,-364,-698,-421,-249,193,-396,285,235,-46,-634,338,279,-211,28,-254,358,96],[-191,-545,-284,9,-40,139,-385,-207,343,-82,-441,-471,-83,-513,-491,-359,107,213,-516,-193,-346,-233,205,-200,162,364,-49,-637,-301,-184,-597,115],[223,-333,218,351,-189,-218,-344,347,-178,213,-445,-237,62,307,364,-648,-261,-575,-527,109,65,112,219,123,-205,-211,265,287,130,-276,444,-694],[447,543,188,-382,-172,455,175,-242,72,-344,-175,-310,189,164,194,-126,803,-348,-77,-172,-33,-128,229,54,383,458,-766,84,316,517,100,-330],[-205,-262,214,250,-261,134,-264,-42,-262,-306,-277,10,-16,-342,-284,-1,332,-82,-194,18,188,-187,-184,-433,-261,45,7,-165,213,-367,-135,407],[561,16,499,-550,343,-38,-144,-611,-152,-252,140,407,41,39,-237,364,-460,-78,-465,610,17,-280,-108,246,-132,561,-159,-564,-16,-48,-117,378],[-42,312,-26,-54,3,-115,42,-362,-26,287,-216,14,28,146,215,-106,166,-83,242,-44,-180,29,264,-427,217,-126,-77,345,137,154,-291,-116],[-576,28,387,-42,668,-415,-136,402,169,248,-305,-536,354,350,-768,-249,-306,462,156,640,-549,195,-367,-134,-432,-320,519,-76,744,680,-205,419],[-301,-372,149,-84,-247,-521,-627,-59,-333,555,21,-131,-56,831,-62,-414,-438,143,52,477,294,-199,-534,-657,493,551,477,-280,-437,219,162,9],[-55,139,-224,394,388,34,-216,-176,526,52,231,-467,122,-508,37,224,-233,522,-704,-422,194,-385,-134,225,108,135,185,163,-87,414,152,279],[-206,409,-104,198,-57,-353,217,-87,-314,-198,-119,58,253,-105,-215,52,-479,6,-158,-72,-185,-480,-276,1,-179,114,459,13,-224,275,-161,-83],[160,164,-304,-439,257,15,271,291,330,45,263,417,432,31,50,62,12,-167,168,-606,91,214,481,-437,493,487,-131,490,-426,295,159,-166],[-467,230,-201,-46,131,-575,257,-40,-518,-365,-140,10,28,55,-326,171,-274,-162,-213,368,-266,-184,-482,159,-129,-183,910,-429,-526,344,-131,-197],[-286,-131,-343,551,93,-425,-217,-117,351,-202,-290,203,-250,256,-280,424,383,-398,14,-26,-484,-229,-439,-452,63,-324,-187,-61,-347,366,-114,114],[-481,-407,-15,-230,491,-295,149,-137,-113,-91,175,180,40,9,-101,-68,-44,-120,-317,4,162,134,-257,308,-461,-79,92,321,176,13,187,-311],[-102,-38,26,-100,-105,-177,51,71,30,125,11,51,39,-12,-69,288,-59,-87,56,33,-183,146,-12,-144,155,81,-164,231,86,-1,207,21],[150,-4,318,-24,-67,-240,28,-275,-227,-58,-175,-303,-93,94,517,76,172,-84,198,-35,-86,175,-27,-250,374,43,137,152,-25,45,-17,19],[169,-422,409,-314,230,861,237,556,-167,-735,72,-243,-496,406,136,122,-207,-347,519,60,-178,-368,-405,30,-635,-156,179,-281,99,89,-798,-436],[353,255,-428,-640,15,441,393,-751,-386,-66,-721,349,154,142,266,-36,852,-387,-413,252,386,-833,-391,-140,-388,-408,364,-729,34,-242,463,459],[249,283,391,-145,3,30,68,-140,-179,195,-194,-135,0,150,818,38,143,16,402,37,-185,195,351,-357,265,86,-88,269,58,140,181,5],[-382,-141,-363,-32,-495,-123,159,678,-13,-329,229,380,277,-412,384,-327,-247,157,505,-127,378,153,950,-438,51,-79,-421,-114,-430,-103,680,-340],[321,100,187,286,25,333,-372,104,-634,14,-216,-302,172,-42,94,-692,-178,-252,-22,-472,-76,174,193,22,-108,-257,-136,76,104,-297,80,-159],[-88,-209,367,211,29,473,-430,-42,-211,-394,-88,-408,207,-564,-180,-570,242,2,-63,-139,340,-98,-104,-197,-347,414,-185,-604,-1,-333,-143,340],[27,123,-359,204,158,-291,-36,-65,-227,-23,-135,19,9,-337,-204,-29,-241,-2,-26,94,-285,-273,-187,91,19,134,519,-1,-456,187,-90,-75],[255,-97,84,-780,-537,717,350,-657,331,562,9,534,-212,-156,125,665,140,-447,411,95,418,73,46,290,727,-365,-411,26,-315,4,-780,-157],[-18,-221,285,23,338,-142,482,-163,239,304,-435,199,-3,71,522,-97,82,794,160,64,-747,661,-205,568,258,180,-107,-445,612,-262,-200,-132],[360,108,136,110,192,-25,-267,-25,106,-126,-23,-90,195,97,85,81,-5,26,-154,-284,20,42,157,204,204,-130,-46,62,329,192,146,-50],[-565,402,230,434,-733,-140,-642,-463,-162,-487,280,-567,-283,480,-1027,-423,763,273,-419,5,832,-545,-952,-11,-575,-130,-335,-156,-556,-132,-218,680],[-74,74,188,-430,-568,-553,252,-519,-353,-735,-597,805,-657,-235,861,813,-661,362,365,-717,-940,-149,568,-386,-82,717,590,62,-284,1019,-852,34],[207,1,-607,-201,6,277,34,287,-156,241,-49,-62,-27,-294,-336,404,-56,385,-245,-335,169,229,-20,135,-89,-462,-192,198,-12,-438,257,-859],[-523,514,-142,-188,427,-742,-10,408,-453,6,-768,-89,-680,-199,336,-129,215,-387,19,-497,453,-392,-257,62,521,-348,1079,150,-304,576,-325,803],[250,-340,154,159,506,98,446,211,702,506,332,127,315,22,275,106,-408,131,260,-350,-138,198,-28,-255,54,537,-123,-688,155,270,-232,-436],[550,423,523,-138,162,-41,132,141,-374,-777,-373,569,594,214,430,492,345,-255,453,578,-537,519,-604,-377,-491,-704,30,-149,-545,108,357,-31],[-377,222,239,1107,116,-121,999,-333,-714,844,553,-146,683,478,278,625,-713,-227,32,441,-1270,1005,931,268,457,953,12,420,-284,24,-252,1111],[243,121,-565,-364,333,193,-161,293,221,208,279,355,634,-116,-192,110,199,-185,89,-261,-82,-73,55,-314,398,423,-171,693,-253,171,497,-165],[-305,-270,323,211,-240,284,-443,-366,-180,-632,-83,-69,289,-501,-280,-350,466,70,-313,-330,370,147,-61,-352,-384,529,-199,-543,162,-552,-162,402],[-199,-206,-320,343,-31,-598,-103,-360,346,-257,-94,421,-214,210,-61,792,341,-180,59,229,-131,-149,-582,-177,273,-306,-29,172,-419,178,-474,32],[-182,-634,-198,-262,401,-211,376,44,-143,-22,210,141,255,-185,-82,86,76,-247,-256,-311,177,-92,-126,245,-315,-219,-109,257,160,73,338,-314],[477,564,-202,-174,-207,230,-8,-289,339,-458,-364,-447,419,94,278,-248,302,-147,200,108,-219,-50,22,-329,491,461,-325,-184,246,474,310,-274],[-575,325,-379,-553,-119,-259,-2,-8,240,-351,147,460,-275,-246,-544,212,514,-41,400,35,-512,-144,194,663,80,-260,-112,-2,424,-270,303,516],[366,56,306,534,-193,483,-112,239,-416,-117,119,-250,-157,-144,220,-892,-58,-547,46,-315,-54,189,202,40,103,-489,-125,-229,154,-302,327,-23],[-333,-163,5,514,-100,-231,-53,-119,240,-313,173,506,-354,412,-223,342,513,-377,166,65,-247,-212,-124,-159,91,53,-14,152,-320,-30,-195,1],[111,483,6,-24,475,250,-468,194,257,135,-128,-58,-296,54,187,651,-179,-140,353,333,-179,332,-37,135,-612,26,-30,-639,-350,334,-278,-216],[69,213,-256,617,-423,-47,823,-8,-480,169,-536,228,23,-261,-499,-253,148,364,-228,406,-521,-488,437,-222,60,-463,-201,68,-395,293,166,-349],[362,-187,20,347,187,416,-139,-325,-169,-380,-688,-137,-398,734,166,416,-568,-171,-2,185,182,30,-299,-173,-177,573,-509,-66,431,731,-25,330],[137,-92,558,138,175,0,-48,403,346,-468,-482,92,-137,-194,-260,389,-352,-201,460,-148,-137,-391,322,-475,721,234,57,-113,-118,-115,259,-247],[-348,-262,-147,525,139,431,-211,389,-121,260,64,720,-155,-12,393,573,-119,286,492,295,-432,482,511,-13,703,642,746,-485,372,287,-123,-24],[-259,-163,484,63,-86,23,-137,-89,-153,-234,86,-340,18,-154,-217,-252,333,10,-32,-324,9,-102,-166,-155,-472,321,51,-118,-80,-237,-230,164],[292,-142,99,316,-207,-265,-92,579,-66,264,-28,-403,-210,317,234,-704,-303,-426,-310,-54,346,197,721,329,-220,-116,249,285,358,-417,350,-529],[-352,-171,396,-58,-112,-726,-633,-32,-275,46,110,-208,51,706,-358,-570,-243,242,359,200,311,-313,20,-677,577,308,594,3,-609,19,479,147],[254,297,390,-106,-135,-338,-1,-10,489,356,197,32,-212,-367,-184,-386,-73,-116,457,381,-240,-96,-199,-398,-77,136,-327,-145,399,-2,-498,-278],[-284,-237,16,55,400,200,275,-60,-258,30,397,231,396,-31,-143,-180,81,-235,-406,-31,480,-144,-312,207,-308,-52,-75,298,109,170,96,-359],[-38,-191,223,144,187,531,379,-747,814,578,217,134,-290,-656,-83,666,-134,-22,-225,-312,374,-432,-446,348,426,-407,-238,401,-233,406,-294,40],[-242,338,-279,-298,-352,-9,929,-40,732,-158,-467,58,1155,-4,523,-104,-498,912,961,236,593,-295,-309,-1156,140,-762,520,-330,616,-256,253,882],[-390,-209,-106,-26,515,-43,305,-210,10,-119,244,244,198,-10,-242,-232,125,-199,-137,38,-34,39,-131,252,-299,107,-227,213,168,-56,226,-69],[56,90,-545,-13,-70,24,51,148,-102,10,-185,-216,64,-514,-200,195,193,401,-129,-55,-60,355,-161,136,-150,-230,-6,180,-63,-218,3,-160],[-102,132,-35,322,588,358,78,-32,807,167,472,-125,-20,-536,-28,421,-234,380,-215,-125,165,-505,-39,309,-69,-140,127,316,174,313,-52,177],[-508,-447,-215,-596,177,-386,401,329,398,193,-65,-518,-33,841,1222,603,-883,468,379,681,195,-448,484,270,522,-480,-364,-686,85,-411,-1042,-499],[-30,-521,-337,-446,136,-228,-118,-257,368,291,-312,-462,-481,-298,14,-176,-47,269,-320,27,-368,-142,551,-154,567,166,132,-386,-392,171,-515,-376],[-341,-32,-244,-65,-379,-281,-557,-898,38,323,-45,710,-444,-351,871,127,1,87,-545,-92,251,429,-563,-63,291,210,-88,631,-62,43,641,36],[772,156,519,-482,550,156,-341,-221,-214,-297,3,685,-173,4,-179,650,-7,61,-386,402,244,-406,-92,341,-183,442,-295,-268,416,115,235,214],[337,-339,-104,70,-381,-195,-498,-364,653,537,107,-546,-213,579,-498,300,292,71,-301,53,-173,181,430,219,56,130,452,470,225,336,306,388],[2,-130,-582,-350,-216,239,234,5,566,54,-258,355,-212,387,-208,-267,-512,151,-242,276,-270,10,145,-205,-438,398,253,-291,-42,-111,98,306],[-240,-245,-241,-316,-424,609,462,-545,-50,-304,596,-271,441,371,-187,-255,263,-124,496,-7,-282,434,-185,416,212,-526,443,21,192,250,-407,-563],[-131,-319,322,104,-107,144,-219,-81,-69,-312,-94,-126,314,-125,-209,-322,375,66,-49,-73,194,-158,-285,-361,-320,259,-6,-342,96,-72,-61,238],[225,314,-446,10,-151,106,-154,502,74,156,46,176,-146,-464,-288,451,86,652,-234,-273,58,417,-171,190,-61,-257,132,160,-79,-465,-130,-255],[748,388,-275,246,344,488,-238,498,-303,742,15,-829,451,258,4,662,111,-54,-210,107,214,667,-573,-629,-156,605,847,-715,-427,-250,497,-55],[474,108,647,-408,101,-95,-498,560,-236,449,-193,-314,155,451,-24,-323,437,-751,189,110,-319,-245,335,344,253,-603,-528,385,-233,354,-310,255],[176,107,127,276,-387,337,-287,290,-66,187,-107,-253,-341,-285,166,-674,-139,-279,-183,-390,-59,57,124,26,30,-264,-171,75,-55,-295,200,-129],[-560,192,-171,-108,289,450,274,-118,547,110,55,528,160,502,-85,-69,144,222,119,245,509,-21,72,109,91,589,-273,-261,-551,-279,-780,145],[514,-105,-79,200,-318,687,-141,261,-600,129,-180,-183,-270,-419,98,-955,1,-299,319,-199,-293,360,202,35,82,-270,-279,-184,-118,-183,245,-172],[-18,158,-123,-507,-74,-714,-50,161,303,-405,227,343,384,139,-55,436,-179,435,-253,141,66,-111,575,-9,-60,-202,-202,262,439,-650,-583,102],[330,-80,311,-441,-574,-227,583,-141,-106,263,394,-204,-217,121,203,81,-31,-320,47,-108,351,-156,-352,272,40,-25,575,-195,418,88,-137,94],[-113,-185,250,604,-158,-526,-147,629,56,-67,0,-374,-163,322,280,-576,-440,-318,-469,128,137,231,172,418,-508,-134,386,372,208,-304,360,-653],[-266,-457,39,165,-291,53,-424,-29,-182,-188,1,36,29,-327,-368,-245,258,7,-305,-329,-165,-209,-85,-422,-350,411,-123,-199,46,-238,-306,225],[-820,-149,-65,-361,345,-526,541,103,-143,-218,3,372,137,54,-86,-222,116,-566,-458,411,197,-245,-42,57,-387,-91,-278,240,216,463,158,-123],[284,96,-332,143,18,121,-213,406,23,92,300,-349,-86,-440,-269,678,-54,434,-109,-512,-20,385,-68,-98,-44,-50,97,205,-21,-484,-5,-451],[-248,-287,61,112,-108,463,-404,-6,-171,-415,93,-114,238,-498,-238,-644,280,-110,-229,-157,211,-252,-130,-191,-219,118,13,-557,136,-353,-110,216],[218,118,-498,316,277,210,-198,329,-270,207,216,-126,3,-190,-170,458,103,553,-323,-366,102,517,-199,-55,-400,-438,-85,376,66,-322,4,-306],[516,-155,-372,-110,474,276,152,324,277,-258,169,-553,-258,60,312,-35,370,307,275,194,188,22,80,-60,392,-30,247,-134,304,475,240,391],[-163,399,342,12,241,-713,370,-420,133,744,-500,82,-794,355,-139,121,373,153,-144,-357,224,-15,-434,-734,-723,716,615,-136,281,-608,373,-290],[667,250,278,473,-327,633,-197,584,-619,389,-131,-350,-204,-57,41,-847,-228,-195,-181,-506,206,146,106,401,-112,-294,-418,239,-8,-256,379,-91],[324,149,440,-366,22,-205,-627,289,-15,277,-134,-177,279,891,76,-259,489,-472,118,667,-34,-401,145,429,277,-339,-435,53,-100,310,-181,333],[-400,-461,37,-275,256,-126,92,-196,-172,76,392,273,137,-138,-324,-110,59,-125,-552,-49,295,-125,-285,523,-222,-29,-66,242,41,364,301,-122]],"b":[[358,-35,-298,-513,795,-777,-969,293,-503,-909,85,269,721,-568,177,181,301,-500,109,-149,-118,61,1169,965,57,515,867,710,700,465,1039,-1237,-356,574,-352,749,-13,-406,453,-456,-672,349,820,-93,-37,161,-120,257,184,-456,-280,-135,67,-380,-387,-415,-789,480],[-503,-43,-1401,-6,-81,1148,-779,332,965,-33,-804,711,-185,664,659,673,279,-57,733,-361,-883,-238,55,994,61,-490,459,-77,-598,295,954,-1457,625,26,-652,-223,-830,-410,370,214,142,42,-614,805,235,341,-319,-310,924,-561,-24,228,195,-931,-673,-554,459,444],[635,-459,606,-132,22,392,346,690,-401,-26,-670,914,132,-255,-674,-581,-640,-543,698,394,340,-1278,906,-510,426,719,757,-1279,541,473,190,-155,-962,-230,-346,-406,-700,502,-214,-273,301,319,-426,-550,-18,-810,266,200,-100,439,68,417,128,36,-298,117,-813,742],[1385,-156,214,640,197,-4,-169,1980,-219,-840,-101,-363,192,-382,404,-568,-565,-285,799,526,-508,-387,-731,174,153,77,-824,24,-1185,625,-130,-505,-568,-493,-68,308,-299,23,223,935,-127,635,-155,-620,743,-196,-666,-776,-368,361,774,155,-459,1040,1376,-457,-914,-403],[-440,-103,-879,-879,-375,-438,312,-264,293,10,432,86,-749,519,-777,-244,570,-975,-506,-458,361,-172,817,329,354,211,11,192,-675,663,-435,1742,-410,-353,-418,269,54,-122,-310,498,595,-238,749,97,1024,-947,-492,-341,779,831,-496,478,-599,397,52,495,-338,389],[-485,-15,-215,-221,637,-197,32,2003,1046,-800,-773,-633,-73,-965,-178,-1038,637,-314,-223,-429,661,570,114,428,32,-340,-343,473,-435,-46,408,-604,577,350,937,513,227,-821,-501,-505,-295,425,430,681,345,-684,-459,916,937,226,621,-1182,-278,575,-1115,-534,-476,-173],[-548,132,-652,-513,-163,143,-961,-1078,92,262,-166,124,-736,-3,901,-226,-36,531,553,56,380,-85,-366,-262,775,84,-1321,-202,990,-7,-39,774,-700,456,676,-138,-566,-1242,-430,874,175,621,460,687,-173,376,630,597,-915,686,678,301,96,-604,-655,588,-155,25],[1373,183,349,-55,793,290,-469,436,-104,410,-44,-252,-501,430,-40,-73,473,653,-1372,333,983,4,-705,380,708,713,898,1104,321,-45,-663,-101,-878,-1048,-681,-309,-416,-114,-1051,-521,237,-104,733,-376,-643,-438,365,-1072,33,-379,485,-651,-825,996,-171,-72,-187,-136],[-543,198,-640,-166,-1458,381,-174,-868,379,126,1022,770,1064,-932,-937,-62,504,275,-157,387,-45,741,-304,-530,952,724,-599,-381,-372,-480,316,-462,-235,-342,18,-461,441,-410,-524,-759,484,891,296,431,1444,676,-968,533,474,-457,-386,244,-741,-288,637,323,349,-543],[192,228,-504,-591,402,-38,-1282,-1025,503,306,179,556,676,-22,557,-41,98,-438,857,-873,-672,-278,-683,929,655,-306,783,253,471,455,-660,-140,684,-496,-628,-429,101,174,375,-194,-22,-109,-625,87,306,-7,-432,911,257,687,490,750,-523,38,-793,181,-279,-1140],[-319,-32,-488,795,-581,523,-736,815,-63,900,-838,500,-170,-1019,-523,434,372,51,-550,-1076,308,-565,228,48,676,-771,-68,471,461,915,-493,793,-291,-641,956,-723,-591,183,310,550,-428,588,377,-859,586,-311,339,-20,-95,818,776,-585,-472,389,-277,-883,177,-850],[-796,-190,-458,-15,-239,-787,-150,-890,698,-679,-370,-214,-899,-8,468,839,414,404,-556,566,-360,384,843,-723,-160,107,-453,-350,-360,-435,-825,728,608,473,-516,-383,-786,-404,908,101,-627,-169,-704,-81,-712,176,261,694,-54,-57,-38,256,351,917,843,21,789,536],[-60,111,251,-421,-1077,-250,647,15,545,161,-204,-188,-490,-943,264,256,1093,774,140,-379,-843,-538,27,674,329,-637,453,-233,-702,919,221,462,-690,396,693,-849,-631,167,497,883,981,701,-623,565,-58,436,-231,-531,-159,-442,910,-1031,-255,-590,-589,172,-557,780],[541,175,-653,376,-574,-69,-865,-1227,846,758,191,-662,813,-343,11,653,-159,-508,309,-368,815,386,-114,479,-321,-650,1071,-1445,-485,251,206,-280,164,-186,438,392,-726,1260,-306,33,178,-45,210,163,-1207,474,-397,-654,-110,592,-484,544,-228,-412,285,378,-359,142],[1002,-34,-1291,-441,270,-166,31,-1213,-96,827,575,-161,-749,250,-732,-123,-215,293,115,379,583,-440,-677,-356,492,-781,-76,-805,-110,701,133,-585,704,655,-896,-235,-260,-722,768,-1260,-1105,872,409,134,-155,73,692,-29,243,548,525,-443,409,164,-605,1070,-687,871],[-2016,31,-552,450,-1723,-573,-965,-2322,-216,351,971,-571,147,-348,-120,736,-18,-249,98,678,228,-782,762,823,-67,763,-518,1427,346,495,-343,-330,-90,-395,-289,810,-713,-762,-53,568,-223,315,-5,-51,662,357,406,754,498,116,55,324,669,-20,921,82,-62,359],[-639,-158,1048,507,170,535,824,500,441,-663,-768,-287,166,253,270,148,225,-572,-614,-41,-440,-1131,-338,278,-472,-289,910,-150,-85,-734,845,115,20,396,173,-963,-70,-511,343,-1218,-611,-835,842,346,-435,-106,-493,127,-154,303,-240,588,-366,380,1126,-236,920,561],[-1143,36,603,699,-999,991,-808,-857,33,442,-257,-164,-259,-785,743,491,-472,915,-262,406,-398,-332,-28,123,704,-410,-948,1489,-359,-495,-467,-884,412,506,-172,125,240,198,-62,-206,1053,442,182,-477,471,281,653,-647,-146,-418,685,-65,481,-277,-927,772,-397,-600],[-978,94,-477,-442,806,-486,-371,-397,285,-551,803,711,-589,158,-302,-366,430,1077,-242,50,922,-610,-741,-385,-96,533,226,-654,-254,420,-207,-1247,-653,-200,549,-465,-792,253,-500,-335,585,665,476,940,-1127,649,-732,364,900,874,-306,-220,668,907,155,266,548,521],[-60,133,-496,-436,-1348,-249,-188,-747,820,465,451,531,-100,-822,1042,808,-798,-15,-26,-663,489,333,1015,811,-1021,-468,967,-1313,-549,-181,-190,3,644,258,138,-446,-51,621,438,1097,1048,-285,407,221,-780,144,-516,-249,334,684,-482,-484,-654,352,134,439,-85,579],[621,-199,391,640,-537,72,174,501,719,696,463,-505,274,301,-294,592,147,700,-342,-912,-21,-594,243,425,-406,58,-80,161,833,-855,29,674,91,479,-383,426,-676,491,772,-1201,-179,391,384,616,549,708,-616,457,-210,-825,-1069,297,-680,-559,-482,-517,-951,-621],[346,199,-1520,751,448,-800,684,-229,226,-946,-580,-450,383,-559,-440,410,118,-176,591,366,-675,240,-583,778,46,-237,-336,1151,-129,601,-218,-348,498,-772,559,215,-197,-403,633,69,4,-389,-134,-679,-1090,609,-445,-79,498,843,1008,-39,-619,269,-415,731,-439,1032],[1031,143,-251,-745,566,-893,54,-1015,390,529,549,-468,470,-289,456,395,839,758,782,-210,-199,247,-268,-961,-506,158,357,-198,-357,770,101,-356,-567,-1237,-382,-383,594,-500,-510,-178,-696,-196,-138,268,-258,-515,55,-187,544,716,529,-628,926,304,-772,164,525,-417],[933,-83,-592,-28,87,586,-869,555,346,-136,167,-602,789,163,-280,-75,-236,-982,401,271,275,39,495,-659,227,-599,521,398,59,-176,72,1012,143,-623,876,520,-56,-1026,-182,514,-589,-815,-44,-321,722,-988,-141,456,549,-228,725,-984,-873,3,-492,638,1216,-564],[-759,24,-1108,-609,502,-645,-558,-567,355,781,302,-85,220,603,296,342,397,-38,679,-416,-238,-673,-437,148,-323,749,569,-808,-34,658,749,-1226,700,150,308,-570,929,656,627,-126,-541,100,497,-1392,142,537,-551,892,-1154,556,-213,-1231,-60,884,205,483,69,-533],[-546,255,1011,-246,-1346,215,214,-105,579,-406,-241,70,117,-748,-451,-349,708,-313,850,793,-422,415,841,676,766,326,-1028,-852,3,134,713,-433,248,-828,-756,242,216,743,-220,801,-561,-876,-108,-514,-487,-390,637,-705,335,466,467,817,569,511,-373,-187,-718,-772],[730,83,-366,-551,-1066,-602,134,-513,-523,-709,-323,-939,492,1504,-445,-444,-214,-169,-145,-309,101,614,-203,851,-714,-20,-857,-46,584,-174,-1000,-452,321,484,828,-861,341,1065,-764,1439,854,303,407,343,74,679,-361,-582,2,259,-595,571,879,891,-90,-141,-377,79],[710,-447,110,523,323,-437,-1043,-1037,-116,-354,92,-113,693,357,361,800,983,33,554,215,-423,-470,-594,-649,-946,200,423,962,-97,464,33,1109,258,-657,-78,553,-887,-233,839,-160,-233,-92,-159,-671,714,601,-617,336,-650,377,-139,214,707,-604,458,-768,287,-121],[425,5,-1272,-405,-218,-681,754,476,-864,58,-552,724,550,-506,-944,308,-307,-373,656,-916,262,89,368,-634,-389,27,-331,148,654,168,799,586,-258,327,547,950,-347,-631,-400,-594,1156,353,574,368,304,865,-453,-336,-250,-436,-705,522,-362,426,-473,1151,494,-255],[-898,351,-867,-440,-203,115,-537,-734,-114,-14,-123,138,601,1002,207,-620,574,-162,763,343,85,-297,67,-207,177,-220,544,-1198,-61,37,1009,511,-206,-672,358,732,73,217,132,397,533,-686,951,51,851,-50,507,306,649,267,-803,-892,614,289,212,-457,-271,160],[1232,-86,-265,-873,316,-410,-174,595,-762,-543,-461,-749,370,-367,155,-827,675,998,-153,-427,-993,467,167,444,-403,527,-599,352,77,-1569,403,792,447,827,-438,367,-545,511,968,-309,79,-868,729,366,-120,-141,-538,-757,-213,688,33,427,-607,398,-352,-588,424,395],[-1823,98,417,525,-506,-223,-171,1176,54,-566,49,-640,370,555,-849,-4,-394,-222,681,489,-662,213,340,-165,-694,-715,492,-1397,-434,730,-334,-1052,-75,782,-1040,-234,-263,103,151,236,860,972,718,543,470,276,267,-237,-500,704,1035,-159,-659,169,31,-688,610,-476]]}
let speechPack
async function loadHindi(){
 if(!window.Vosk)await new Promise((resolve,reject)=>{
  const script=document.createElement('script')
  script.src='./vosk.js';script.onload=resolve;script.onerror=reject
  document.head.append(script)
 })
 const cache=await window.caches?.open('swap-hi-022').catch(()=>null)
 let count=0
 const parts=await Promise.all(['aa','ab','ac','ad','ae','af'].map(async suffix=>{
  const url='https://raw.githubusercontent.com/Akashvishwa29/SwapRakshak-AI/eea9dbba5ed1d5cc41d1042713396f6754e862f7/voice-pack/hindi-'+suffix
  const saved=await cache?.match(url).catch(()=>null)
  const response=saved||await fetch(url,{signal:AbortSignal.timeout?.(90000)})
  const data=await response.blob()
  if(!response.ok||data.size!==(suffix==='af'?2513860:8388608))throw Error('Incomplete pack')
  if(!saved)await cache?.put(url,new Response(data)).catch(()=>{})
  document.getElementById('notice').textContent='Preparing Hindi · '+(++count)+'/6'
  return data
 }))
 const url=URL.createObjectURL(new Blob(parts,{type:'application/gzip'}))
 try{return await Vosk.createModel(url,-1)}finally{URL.revokeObjectURL(url)}
}
async function infer(_,samples){
 let model
 try{model=await (speechPack??=loadHindi())}
 catch{speechPack=null;throw Error('Hindi pack download failed. Retry on Wi-Fi or use keyboard dictation.')}
 const rec=new model.KaldiRecognizer(16000)
 try{return await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('No clear speech detected. Try again.')),15000)
  const segments=[]
  let final=false
  function flush(){
   if(!final){final=true;rec.retrieveFinalResult()}
  }
  rec.on('partialresult',flush)
  rec.on('result',m=>{
   if(m.result.text)segments.push(m.result.text)
   if(!final)return flush()
   clearTimeout(timer)
   if(segments.length)resolve(segments.join(' '))
   else reject(Error('No clear speech detected.'))
  })
  rec.acceptWaveformFloat(samples,16000)
 })}finally{rec.remove()}
}

const init=async()=>{
const SQL=await initSqlJs({locateFile:f=>'./'+f})
const key='swaprakshak-v1'
let saved=sessionStorage.getItem(key)
const raw=new SQL.Database(saved?Uint8Array.from(atob(saved),c=>c.charCodeAt(0)):undefined)
function persist(){
 const a=raw.export();let b=''
 for(let i=0;i<a.length;i+=16384)b+=String.fromCharCode(...a.subarray(i,i+16384))
 try{sessionStorage.setItem(key,btoa(b))}catch{document.title='Storage full · Reset demo'}
}
const db={exec:q=>raw.run(q),prepare(q){
 function rows(...args){let stmt=raw.prepare(q),a=[];try{stmt.bind(args);while(stmt.step())a.push(stmt.getAsObject());return a}finally{stmt.free()}}
 return {get:(...args)=>rows(...args)[0],all:rows,run(...args){raw.run(q,args);return {lastInsertRowid:raw.exec('SELECT last_insert_rowid()')[0].values[0][0]}}}
}}
db.exec(`

CREATE TABLE IF NOT EXISTS recovery(incident INTEGER PRIMARY KEY,baseline TEXT,downSince INTEGER,downtime INTEGER DEFAULT 0,ended INTEGER);
CREATE TABLE IF NOT EXISTS attempts(id INTEGER PRIMARY KEY,incident INTEGER,at INTEGER,tech TEXT,note TEXT,photo TEXT,outcome TEXT,snapshot TEXT);
CREATE TABLE IF NOT EXISTS network(id INTEGER PRIMARY KEY,state TEXT);
CREATE TABLE IF NOT EXISTS incidents(id INTEGER PRIMARY KEY,station INTEGER,summary TEXT,priority TEXT,stage TEXT,tech TEXT,started INTEGER,details TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS active ON incidents(station) WHERE stage NOT IN ('Closed','Archived');
CREATE TABLE IF NOT EXISTS history(id INTEGER PRIMARY KEY,incident INTEGER REFERENCES incidents(id),stamp TEXT,seconds INTEGER,stage TEXT,note TEXT);
`)
const sql=q=>db.prepare(q),active=()=>sql("SELECT * FROM incidents WHERE stage NOT IN ('Closed','Archived')").all()
const techs=['Priya','Aman','Kabir','Neha','Dev','Zoya','Ali','Meera']
const plan=require('./planner')
function recommendations(c){return plan.rank(sim.snapshot(),c,active(),techs)}
const agent=require("./agent").install(db,sim,active,record,techs,recommendations)
function reading(i){
 const n=sim.snapshot(),s=n.stations[i],lost=s.fault==='Network loss'
 return {at:n.elapsed,alarm:s.hold?'Safety hold':s.fault||'None',channels:lost?null:sim.capacity(s),ready:lost?null:s.ready,pack:s.pack||null,charge:lost?null:s.packTest?(s.packTest.complete?'Charged':s.packTest.seconds+' s progress'):null,power:lost?'Unknown':s.fault==='Power outage'?'Off':'On',heartbeat:lost?'Missing':'Live'}
}
function track(c,end=false){
 const now=reading(c.station)
 const row=sql('SELECT * FROM recovery WHERE incident=?').get(c.id)
 const down=now.power==='Off'||now.alarm==='Safety hold'||now.ready===0
 if(!row){
  sql('INSERT INTO recovery(incident,baseline,downSince) VALUES(?,?,?)').run(c.id,JSON.stringify(now),down?now.at:null)
  return
 }
 const prior=row.downSince
 if(!end&&down===(prior!=null))return
 sql('UPDATE recovery SET downtime=?,downSince=?,ended=? WHERE incident=?').run(row.downtime+(prior==null?0:now.at-prior),down&&!end?now.at:null,end?now.at:null,c.id)
}
function metrics(){
 const n=sim.snapshot(),rows=sql('SELECT r.*,i.stage FROM recovery r JOIN incidents i ON i.id=r.incident').all()
 let downtime=0,total=0,closed=0
 for(const r of rows){
  r.before=JSON.parse(r.baseline);delete r.baseline
  r.age=(r.ended??n.elapsed)-r.before.at
  if(r.downSince!=null)r.downtime+=n.elapsed-r.downSince
  downtime+=r.downtime
  if(r.stage==='Closed'){closed++;total+=r.age}
 }
 const attempts=sql('SELECT * FROM attempts ORDER BY id DESC').all()
 for(const a of attempts){a.after=a.snapshot?JSON.parse(a.snapshot):null;delete a.snapshot}
 return {rows,attempts,downtime,closed,mttr:closed?Math.round(total/closed):null,failed:attempts.filter(a=>a.outcome==='Reopened').length}
}
function tour(){
 // Exercise the live engine in a savepoint. Restore both memory and SQLite on every exit.
 const old=structuredClone(sim.snapshot()),frames=[]
 db.exec('SAVEPOINT guided')
 try{
  reset();syncHolds()
  const i=13,id=active().find(c=>c.station===i).id
  const run=(op,fields={})=>{act({i,id,op,...fields});syncHolds()}
  const phase=()=>active().find(c=>c.id===id)
  const frame=(title,detail)=>frames.push({title,detail,reading:reading(i)})
  run('report',{note:'तीन चार्जर काम नहीं कर रहे हैं'})
  agent.step();agent.step()
  const a=agent.get(id)
  frame('Hindi report · BS-014',a.cause+' · '+a.obs.facts)
  for(const yes of [true,true]){
   const q=agent.get(id)
   run('answer',{value:{yes,round:q.round,revision:q.revision}})
   frame(q.question,'Partner answered Yes. '+(phase().tech?'Auto-assigned '+phase().tech+'.':a.reason))
  }
  run('inject',{i:2,value:'Demand surge'})
  run('route')
  frame('Protect nearby stations',sim.snapshot().flow.sent+' simulated drivers redirected to stations with available capacity.')
  run('start');run('reportFix',{note:'Premature repair claim'})
  advance()
  check(phase()?.stage==='Reopened','Demo expected a failed probe')
  frame('First attempt · Reopened','Alarm remains active. Only five of eight channels work.')
  run('start');run('clear');run('reportFix',{note:'Alarm cleared'})
  advance();advance();advance()
  check(sql('SELECT stage FROM incidents WHERE id=?').get(id).stage==='Closed','Demo verification incomplete')
  frame('Verified · Closed','All checks passed for 30 simulated seconds. The repair is now verified.')
  return frames
 }finally{db.exec('ROLLBACK TO guided; RELEASE guided');sim.load(old)}
}

function record(c,stage,note){
 if(['Reopened','Closed','Archived'].includes(stage)){
  sql("UPDATE attempts SET outcome=?,snapshot=? WHERE incident=? AND outcome='Verifying'").run(stage,JSON.stringify(reading(c.station)),c.id)
 }
 if(['Closed','Archived'].includes(stage)){track(c,true);sim.snapshot().stations[c.station].reported=null;sim.snapshot().stations[c.station].packTest=null}
 sql('UPDATE incidents SET stage=?,tech=?,started=?,details=? WHERE id=?').run(stage,c.tech,c.started,c.details,c.id)
 sql('INSERT INTO history(incident,stamp,seconds,stage,note) VALUES(?,?,?,?,?)').run(c.id,new Date().toISOString(),sim.snapshot().elapsed,stage,note)
 sim.log(c.station,'INC-'+c.id+' · '+stage,true)
}
function open(i,msg,priority){
 let id=sql("INSERT INTO incidents(station,summary,priority,stage) VALUES(?,?,?,'Open')").run(i,msg,priority).lastInsertRowid
 record({id,station:i,tech:null,started:null,details:null},'Open',msg)
 agent.begin({id,station:i},msg)
 if(agent.get(id).hazard)sim.snapshot().stations[i].hold=true
 track({id,station:i})
}
function reset(){
 for(let c of active())record(c,'Archived','Simulator reset before resolution')
 sim.reset()
 for(let s of sim.snapshot().stations)if(s.fault)open(s.i,s.fault,s.fault==='Power outage'?'Critical':'High')
}
function transact(fn){
 db.exec('BEGIN IMMEDIATE')
 try{fn();sql('INSERT OR REPLACE INTO network VALUES(1,?)').run(JSON.stringify(sim.snapshot()));db.exec('COMMIT')}
 catch(e){db.exec('ROLLBACK');if(sql('SELECT state FROM network').get())load();throw e}
}
function load(){let r=sql('SELECT state FROM network').get();if(r)sim.load(JSON.parse(r.state));else transact(reset)}
load()
function check(ok,msg='State changed. Refresh and retry.'){if(!ok)throw Error(msg)}
function note(b){check(typeof b.note==='string'&&b.note.trim()&&b.note.length<=500,'Enter a note of 1–500 characters.');return b.note.trim()}
function act(b){
 let {op,i}=b,n=sim.snapshot()
 if(op==='reserve'){
 check(Number.isInteger(i)&&n.stations[i]&&Number.isInteger(b.to)&&i!==b.to&&n.stations[b.to])
 const km=plan.distance(i,b.to)
 if(b.range!==undefined)check(Number.isFinite(b.range)&&b.range>=km&&b.range<=100,'Outside remaining range. Refresh alternatives.')
 check(km<=10&&plan.overview(n)[b.to].slots>0,'No remaining capacity. Refresh alternatives.')
 check(typeof b.ticket==='string'&&/^[a-z0-9-]{8,60}$/i.test(b.ticket)&&!n.flow.trips.some(t=>t.ticket===b.ticket),'Reservation already active')
 n.flow.trips.push({from:i,to:b.to,km,due:n.elapsed+Math.ceil(km*120),count:1,ticket:b.ticket,logged:true})
 n.flow.sent++;sim.log(i,'Driver accepted alternative station',true);return
 }
 if(op==='dispatchAll'){
 const cases=active()
 for(let t of plan.dispatch(n,cases,techs)){
 const c=cases.find(c=>c.id===t.id)
 c.tech=t.name;record(c,'Assigned','Optimized dispatch · '+t.name+' · '+t.required+' · '+t.eta+' min ETA')
 }
 return
 }
 if(op==='route')return plan.route(n,sim.log,true)
 if(op==='auto'){check(typeof b.value==='boolean');n.flow.auto=b.value;if(b.value)plan.route(n,sim.log,true);return}
 if(op==='reset')return reset()
 if(op==='pause'){check(typeof b.value==='boolean');return sim.load({...n,paused:b.value})}
 if(op==='speed'){check([1,5,10,60].includes(b.value));return sim.load({...n,speed:b.value})}
 check(Number.isInteger(i)&&n.stations[i])
 let s=n.stations[i],c=active().find(c=>c.station===i)
 if(op==='inject'){
  check(!s.fault&&['Power outage','Network loss','Charger failure','Demand surge','Battery shortage','Pack not charging'].includes(b.value))
  sim.apply(i,b.value)
  plan.route(n,sim.log,n.flow.auto)
  if(!c)return open(i,b.value,b.value==='Power outage'?'Critical':'High')
  agent.begin(c,b.value);return record(c,c.stage==='Verifying'?'Reopened':c.stage,'New fault · '+b.value)
 }
 if(op==='report'){
  if(c)agent.begin(c,note(b))
  if(c)return record(c,c.stage==='Verifying'?'Reopened':c.stage,'Additional report · '+note(b))
  check(['Normal','High','Critical'].includes(b.priority))
  return open(i,note(b),b.priority)
 }
 check(c&&c.id===b.id)
 if(['answer','refresh','clarify','escalate','release'].includes(op))return agent.action(c,op,b.value)
 if(op==='clear'){
  check(s.fault)
  sim.apply(i,'')
  agent.action(c,'refresh')
  return record(c,c.stage,'Simulator fault cleared. Verification still required.')
 }
 if(op==='assign'){
  check(['Open','Assigned','Reopened'].includes(c.stage)&&techs.includes(b.value))
  check(!active().some(x=>x.id!==c.id&&x.tech===b.value),'Technician already busy.')
  check(recommendations(c).some(t=>t.name===b.value),"Technician lacks required skill.")
  c.tech=b.value;return record(c,'Assigned','Assigned to '+c.tech)
 }
 if(op==='start'){
  check(['Reopened','Assigned'].includes(c.stage)&&c.tech)
  return record(c,'Repairing',c.tech+' started work')
 }
 check(op==='reportFix'&&c.stage==='Repairing')
 check(!agent.get(c.id)?.hazard,'Safety hold active. Complete simulated safety review first.')
 const photo=b.photo??null
 if(photo!==null){
  check(typeof photo==='string'&&photo.length<=64000&&/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+={0,2}$/.test(photo),'Select a valid compressed JPEG.')
  check(sql('SELECT count(*) AS num FROM attempts WHERE photo IS NOT NULL').get().num<16,'Photo limit reached. Submit notes without a photo.')
 }
 sql("INSERT INTO attempts(incident,at,tech,note,photo,outcome) VALUES(?,?,?,?,?,'Verifying')").run(c.id,n.elapsed,c.tech,note(b),photo)
 if(s.packTest)s.packTest.start=s.packTest.seconds
 c.started=n.elapsed;c.details=null
 record(c,'Verifying',c.tech+' reported repair · '+note(b))
}
function syncHolds(){
 const n=sim.snapshot()
 for(let s of n.stations)s.hold=false
 for(let c of active())if(agent.get(c.id)?.hazard)n.stations[c.station].hold=true
 for(const c of active())track(c)
 if(n.flow.trips.some(r=>n.stations[r.to].hold))plan.route(n,sim.log,n.flow.auto)
}
function advance(){
 const monitored=active()
 let pending=monitored.filter(c=>c.stage==='Verifying')
 for(let j=0;j<sim.snapshot().speed;j++){
  const watch=monitored.filter(x=>!x.finished)
  const available=watch.map(c=>sim.snapshot().stations[c.station].ready>0)
  sim.tick()
  watch.forEach((c,j)=>{if(available[j]!== (sim.snapshot().stations[c.station].ready>0))track(c)})
  plan.route(sim.snapshot(),sim.log)
  for(let c of pending){
   if(c.done)continue
   let n=sim.snapshot(),s=n.stations[c.station],age=n.elapsed-c.started
   // A fresh simulator tick drives the independent functional probe.
   let tests={'Fresh telemetry':s.fault!=='Network loss','Power available':s.fault!=='Power outage','8 charger channels':sim.capacity(s)===8,'No active alarm':!s.fault,'Swap inventory available':s.ready>0}
   if(s.packTest)tests['C01 charging progress']=s.packTest.complete||s.packTest.seconds-(s.packTest.start||0)>=age
   tests['30 s stable']=age>=30
   if(Object.values(tests).slice(0,-1).every(Boolean)&&age<30)continue
   if(Object.values(tests).every(Boolean))monitored.find(m=>m.id===c.id).finished=true
   c.done=true;c.details=JSON.stringify(tests)
   record(c,Object.values(tests).every(Boolean)?'Closed':'Reopened',Object.entries(tests).map(([k,v])=>k+' '+(v?'PASS':'FAIL')).join(' · '))
  }
 }
}
setInterval(()=>{transact(()=>{syncHolds();agent.step();if(!sim.snapshot().paused)advance()});persist()},1000)
function state(){
 let {seed,...network}=sim.snapshot()
 const cases=active()
 return {...network,recovery:metrics(),forecast:plan.overview(network),dispatchPlan:plan.dispatch(network,cases,techs),eligible:Object.fromEntries(cases.map(c=>[c.id,recommendations(c)])),agents:active().map(c=>agent.get(c.id)).filter(Boolean),techs,incidents:sql('SELECT * FROM incidents ORDER BY id DESC').all(),history:sql('SELECT * FROM history ORDER BY id DESC').all()}
}

let busy=false
return async(url,opts={})=>{
 const audio=url==='/speech',b=audio?{}:JSON.parse(opts.body||'{}')
 const json=v=>new Response(JSON.stringify(v))
 if(url==='/api'){
 if(opts.method==='POST'){transact(()=>{act(b);syncHolds()});persist()}
 return json(state())
 }
 if(url==='/tour')return json({frames:tour()})
 if(url==='/benchmark.json')return json([
  {
    "mode": "Wait",
    "served": 0,
    "waiting": 24,
    "minutes": 720,
    "peak": 0,
    "km": 0
  },
  {
    "mode": "Nearest",
    "served": 18,
    "waiting": 6,
    "minutes": 504,
    "peak": 24,
    "km": 141.6
  },
  {
    "mode": "Capacity-aware",
    "served": 24,
    "waiting": 0,
    "minutes": 391.5,
    "peak": 7,
    "km": 180
  }
]
)
 const n=sim.snapshot(),s=n.stations[b.i],req={url},cases=active(),res={end:x=>new Response(x)}
 const buf=opts.body,len=buf?.byteLength
  if(req.url==='/compare'){
 if(!Number.isInteger(b.count)||b.count<1||b.count>100)throw Error('Choose 1–100 drivers')
 return res.end(JSON.stringify({trial:compare(n,b.i,b.count),at:n.elapsed}))
 }
 if(req.url==='/options'){
 const fc=planner.overview(n)
 return res.end(JSON.stringify({options:n.stations.map(d=>({i:d.i,slots:fc[d.i].slots,km:planner.distance(b.i,d.i),queue:d.queue})).filter(x=>x.slots>0&&x.km<=10&&x.i!==b.i).sort((a,b)=>a.km-b.km)}))
 }
 if(busy)throw Error('Local model busy. Retry in a moment.')
 busy=true
 try{
 let text
 if(audio){
 if(len<16000||len%4)throw Error('Record at least half a second.')
 const samples=new Float32Array(buf.buffer.slice(buf.byteOffset,buf.byteOffset+len))
 if(!samples.every(x=>Number.isFinite(x)&&Math.abs(x)<3)||!samples.some(x=>Math.abs(x)>.01))throw Error('No clear speech detected.')
 text=await infer('speech',samples)
 }else{
 const c=cases.find(x=>x.station===b.i)
 if(!c)throw Error('No active case')
 const facts='Station BS-'+String(s.i+1).padStart(3,'0')+'. '+(s.fault||'No current equipment alarm')+'. '+(s.fault==='Network loss'?'Telemetry unavailable.':require('./model').capacity(s)+' of 8 chargers available. '+s.ready+' batteries ready.')+' Incident status '+c.stage+'.'
 text=(s.pack?'Pack status · ':'Local AI draft · ')+predict(s,c,compact)+'\n\nSimulator readings · '+facts

 }
 return res.end(JSON.stringify({text}))
 }finally{busy=false}
}
}
// A restored tab must read the latest database before its timer writes again.
window.addEventListener?.('pageshow',e=>{if(e.persisted)location.reload()})
let ready=init()
window.demoFetch=async(...args)=>{try{return await (await ready)(...args)}catch(e){console.error(e);return new Response(JSON.stringify({error:e.message}),{status:400})}}
})()