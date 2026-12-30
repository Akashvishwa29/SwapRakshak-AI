(()=>{
const factories={},cache={}
function require(name){if(!cache[name]){let m={exports:{}};factories[name](m);cache[name]=m.exports}return cache[name]}
factories["./planner"]=function(module){
const positions=[[15,19],[28,25],[35,12],[51,15],[70,20],[89,23],[20,37],[38,36],[52,29],[68,39],[82,36],[10,56],[26,51],[48,47],[59,55],[91,50],[20,68],[36,63],[48,73],[65,68],[80,62],[24,81],[35,90],[66,82],[75,91]]
const homes=[13,5,12,20,1,21,23,8]
const skills=['charger power safety','power network','charger network','charger safety','power charger','network safety','power safety','network charger']
function distance(a,b){
 const [x,y]=positions[a],[u,v]=positions[b]
 return Math.round(Math.hypot(.45*(x-u),.4*(y-v))*10)/10
}
function skill(s,c){
 if(s.hold)return 'safety'
 if(c.priority==='Critical'&&s.fault!=='Power outage')return 'safety'
 return {'Power outage':'power','Charger failure':'charger','Network loss':'network'}[s.fault||c.summary]||'general'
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
 const jobs=s.jobs.slice(0,down?0:s.fault==='Charger failure'?5:8)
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
 let {stations,flow:f,elapsed}=n
 if(!force&&elapsed%30&&!f.trips.some(r=>r.due<=elapsed||stations[r.to].fault||stations[r.to].hold))return
 let keep=[]
 for(let r of f.trips){
 const dest=stations[r.to]
 if(dest.fault||dest.hold){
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
 const delta=r.count-retained
 stations[r.from].queue+=delta;f.cancelled+=delta
 log(r.from,delta+' reservations released · receiving capacity fell',true)
 }
 available[r.to]-=retained
 if(retained&&elapsed>=r.due){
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
if(f==='Battery shortage')s.ready=0
if(f==='Demand surge')s.queue+=18
log(i,f||old+' cleared in simulator',true)}
function tick(){
elapsed++
for(let s of stations){
let n=capacity(s)
if(--s.next<=0){s.queue++;s.next=s.fault==='Demand surge'?30:150+Math.floor(rand()*240)}
for(let j=Math.min(n,s.jobs.length)-1;j>=0;j--)if(--s.jobs[j]<=0){s.jobs.splice(j,1);s.ready++;if(s.fault!=='Network loss')log(s.i,'Battery fully charged')}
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
let pipes={}
async function infer(kind,input){
 const {pipeline,env}=await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js')
 env.allowLocalModels=false
 env.backends.onnx.wasm.numThreads=1
 const speech=kind==='speech'
 const pipe=await (pipes[kind]??=pipeline(speech?'automatic-speech-recognition':'text-generation',speech?'Xenova/whisper-small':'onnx-community/Qwen2.5-0.5B-Instruct',{dtype:speech?'q8':'q4',device:'wasm',progress_callback:e=>{if(e.status==='progress'&&e.total>10000000)document.getElementById('notice').textContent='Loading '+e.file.split('/').pop()+' · '+Math.round(e.progress)+'%'}}).catch(err=>{delete pipes[kind];throw Error('Model download failed. Check your connection and retry. Text mode remains available.')}))
 if(speech)return (await pipe(input,{language:'hi',task:'transcribe',max_new_tokens:100})).text.trim()
 const response=await pipe([{role:'system',content:'You summarize incident reports.'},{role:'user',content:"Rewrite in one short sentence. Do not add any facts. "+input}],{do_sample:false,max_new_tokens:85,repetition_penalty:1.12})
 return response[0].generated_text.at(-1).content.trim()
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
function record(c,stage,note){
 sql('UPDATE incidents SET stage=?,tech=?,started=?,details=? WHERE id=?').run(stage,c.tech,c.started,c.details,c.id)
 sql('INSERT INTO history(incident,stamp,seconds,stage,note) VALUES(?,?,?,?,?)').run(c.id,new Date().toISOString(),sim.snapshot().elapsed,stage,note)
 sim.log(c.station,'INC-'+c.id+' · '+stage,true)
}
function open(i,msg,priority){
 let id=sql("INSERT INTO incidents(station,summary,priority,stage) VALUES(?,?,?,'Open')").run(i,msg,priority).lastInsertRowid
 record({id,station:i,tech:null,started:null,details:null},'Open',msg)
 agent.begin({id},msg)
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
  check(!s.fault&&['Power outage','Network loss','Charger failure','Demand surge','Battery shortage'].includes(b.value))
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
 if(['refresh','clarify','escalate','release'].includes(op))return agent.action(c,op,b.value)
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
 c.started=n.elapsed;c.details=null
 record(c,'Verifying',c.tech+' reported repair · '+note(b))
}
function syncHolds(){
 const n=sim.snapshot()
 for(let s of n.stations)s.hold=false
 for(let c of active())if(agent.get(c.id)?.hazard)n.stations[c.station].hold=true
 if(n.flow.trips.some(r=>n.stations[r.to].hold))plan.route(n,sim.log,n.flow.auto)
}
function advance(){
 let pending=active().filter(c=>c.stage==='Verifying')
 for(let j=0;j<sim.snapshot().speed;j++){
  sim.tick()
  plan.route(sim.snapshot(),sim.log)
  for(let c of pending){
   if(c.done)continue
   let n=sim.snapshot(),s=n.stations[c.station],age=n.elapsed-c.started
   // A fresh simulator tick drives the independent functional probe.
   let tests={'Fresh telemetry':s.fault!=='Network loss','Power available':s.fault!=='Power outage','8 charger channels':sim.capacity(s)===8,'No active alarm':!s.fault,'Swap inventory available':s.ready>0,'30 s stable':age>=30}
   if(Object.values(tests).slice(0,-1).every(Boolean)&&age<30)continue
   c.done=true;c.details=JSON.stringify(tests)
   record(c,Object.values(tests).every(Boolean)?'Closed':'Reopened',Object.entries(tests).map(([k,v])=>k+' '+(v?'PASS':'FAIL')).join(' · '))
  }
 }
}
setInterval(()=>{transact(()=>{syncHolds();agent.step();if(!sim.snapshot().paused)advance()});persist()},1000)
function state(){
 let {seed,...network}=sim.snapshot()
 const cases=active()
 return {...network,forecast:plan.overview(network),dispatchPlan:plan.dispatch(network,cases,techs),eligible:Object.fromEntries(cases.map(c=>[c.id,recommendations(c)])),agents:active().map(c=>agent.get(c.id)).filter(Boolean),techs,incidents:sql('SELECT * FROM incidents ORDER BY id DESC').all(),history:sql('SELECT * FROM history ORDER BY id DESC').all()}
}

let busy=false
return async(url,opts={})=>{
 const audio=url==='/speech',b=audio?{}:JSON.parse(opts.body||'{}')
 const json=v=>new Response(JSON.stringify(v))
 if(url==='/api'){
 if(opts.method==='POST'){transact(()=>{act(b);syncHolds()});persist()}
 return json(state())
 }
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
 const issue=s.fault||'No active equipment alarm'
 const draft=await infer('summary','The station has a '+issue.toLowerCase()+'. A technician needs to review the incident.')
 const trustworthy=draft.length<260&&!/[0-9]|resolved|closed|fixed|reset|guarantee|replace|disconnect|reconnect|voltage|shutdown/i.test(draft)&&(draft.toLowerCase().includes(issue.toLowerCase())||(issue==='Network loss'&&/network outage/i.test(draft)))
 text=(trustworthy?'Qwen draft · '+draft:'Template · '+issue+'. Review the current incident record.')+'\n\nSimulator readings · '+facts
 }
 return res.end(JSON.stringify({text}))
 }finally{busy=false}
}
}
let ready=init()
window.demoFetch=async(...args)=>{try{return await (await ready)(...args)}catch(e){console.error(e);return new Response(JSON.stringify({error:e.message}),{status:400})}}
})()