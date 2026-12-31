const http=require('node:http'),fs=require('node:fs'),{DatabaseSync}=require('node:sqlite')
const sim=require('./model')
const port=Number(process.env.PORT||8743),host='127.0.0.1:'+port
const db=new DatabaseSync(process.env.DB||__dirname+'/operations.sqlite')
db.exec(`
PRAGMA journal_mode=WAL;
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
setInterval(()=>{transact(()=>{syncHolds();agent.step();if(!sim.snapshot().paused)advance()})},1000)
function state(){
 let {seed,...network}=sim.snapshot()
 const cases=active()
 return {...network,forecast:plan.overview(network),dispatchPlan:plan.dispatch(network,cases,techs),eligible:Object.fromEntries(cases.map(c=>[c.id,recommendations(c)])),agents:active().map(c=>agent.get(c.id)).filter(Boolean),techs,incidents:sql('SELECT * FROM incidents ORDER BY id DESC').all(),history:sql('SELECT * FROM history ORDER BY id DESC').all()}
}
http.createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store')
 try{
 check(req.headers.host===host)
 if(req.method==='GET'&&['/partner','/driver','/technician','/lab'].includes(req.url)){
 res.setHeader('Content-Type','text/html; charset=utf-8')
 return res.end(fs.readFileSync(__dirname+'/portal.html'))
 }
 if(req.method==='GET'&&['/','/ui.js','/index.html'].includes(req.url)){
  res.setHeader('Content-Type',req.url==='/ui.js'?'application/javascript':'text/html; charset=utf-8')
  return res.end(fs.readFileSync(__dirname+(req.url==='/ui.js'?'/ui.js':'/index.html')))
 }
 res.setHeader('Content-Type','application/json')
 if(req.url==='/benchmark.json')return res.end(fs.readFileSync(__dirname+'/benchmark.json'))
 if(['/speech','/summary','/options','/compare'].includes(req.url))return await require('./features')(req,res,sim.snapshot(),active(),host)
 check(req.url==='/api'&&['POST','GET'].includes(req.method))
 if(req.method==='POST'){
  check(req.headers.origin==='http://'+host&&req.headers['content-type']==='application/json')
  let raw='';req.setEncoding('utf8');for await(let chunk of req){raw+=chunk;check(raw.length<=8192)}
  transact(()=>{act(JSON.parse(raw));syncHolds()})
 }
 res.end(JSON.stringify(state()))
 }catch(e){res.writeHead(400);res.end(JSON.stringify({error:e.message}))}
}).listen(port,'127.0.0.1',()=>console.log('http://'+host))
