const http=require('node:http'),fs=require('node:fs'),{DatabaseSync}=require('node:sqlite')
const sim=require('./model')
const port=Number(process.env.PORT||8743),host='127.0.0.1:'+port
const db=new DatabaseSync(process.env.DB||__dirname+'/operations.sqlite')
db.exec(`
PRAGMA journal_mode=WAL;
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
setInterval(()=>{transact(()=>{syncHolds();agent.step();if(!sim.snapshot().paused)advance()})},1000)
function state(){
 let {seed,...network}=sim.snapshot()
 const cases=active()
 return {...network,recovery:metrics(),forecast:plan.overview(network),dispatchPlan:plan.dispatch(network,cases,techs),eligible:Object.fromEntries(cases.map(c=>[c.id,recommendations(c)])),agents:active().map(c=>agent.get(c.id)).filter(Boolean),techs,incidents:sql('SELECT * FROM incidents ORDER BY id DESC').all(),history:sql('SELECT * FROM history ORDER BY id DESC').all()}
}
http.createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store')
 try{
 check(req.headers.host===host)
 if(req.method==='GET'&&req.url==='/recovery.js'){
  res.setHeader('Content-Type','application/javascript')
  return res.end(fs.readFileSync(__dirname+'/recovery.js'))
 }
 if(req.method==='GET'&&['/partner','/driver','/technician','/lab'].includes(req.url)){
 res.setHeader('Content-Type','text/html; charset=utf-8')
 return res.end(fs.readFileSync(__dirname+'/portal.html'))
 }
 if(req.method==='GET'&&['/','/ui.js','/index.html'].includes(req.url)){
  res.setHeader('Content-Type',req.url==='/ui.js'?'application/javascript':'text/html; charset=utf-8')
  return res.end(fs.readFileSync(__dirname+(req.url==='/ui.js'?'/ui.js':'/index.html')))
 }
 res.setHeader('Content-Type','application/json')
 if(req.url==='/tour'&&req.method==='GET')return res.end(JSON.stringify({frames:tour()}))
 if(req.url==='/benchmark.json')return res.end(fs.readFileSync(__dirname+'/benchmark.json'))
 if(['/speech','/summary','/options','/compare'].includes(req.url))return await require('./features')(req,res,sim.snapshot(),active(),host)
 check(req.url==='/api'&&['POST','GET'].includes(req.method))
 if(req.method==='POST'){
  check(req.headers.origin==='http://'+host&&req.headers['content-type']==='application/json')
  let raw='';req.setEncoding('utf8');for await(let chunk of req){raw+=chunk;check(raw.length<=74000)}
  transact(()=>{act(JSON.parse(raw));syncHolds()})
 }
 res.end(JSON.stringify(state()))
 }catch(e){res.writeHead(400);res.end(JSON.stringify({error:e.message}))}
}).listen(port,'127.0.0.1',()=>console.log('http://'+host))
