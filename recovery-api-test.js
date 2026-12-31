const assert=require('node:assert/strict')
const {spawn}=require('node:child_process')
const origin='http://127.0.0.1:18749'
const p=spawn(process.execPath,[__dirname+'/server.js'],{env:{...process.env,PORT:'18749',DB:':memory:'},stdio:['ignore','pipe','inherit']})
async function call(body,code=200,route='/api'){
 const res=await fetch(origin+route,body?{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
 const data=await res.json();assert.equal(res.status,code,data.error);return data
}
async function test(){
 await require('node:events').once(p.stdout,'data')
 await call({op:'pause',value:true})
 const initial=await call()
 const demo=await call(null,200,'/tour')
 assert.equal(demo.frames.length,6)
 const post=await call()
 for(const k of ['stations','incidents','history','flow','recovery'])assert.deepEqual(post[k],initial[k])
 const dest=(await call({i:13},200,'/options')).options[0].i
 await call({i:13,op:'reserve',to:dest,ticket:'test-rider'})
 let d=await call({i:dest,op:'inject',value:'Pack not charging'})
 assert.match(d.flow.notices[0].status,/cancelled/)
 const id=d.incidents[0].id
 const action=(op,value,code)=>call({op,i:dest,id,value},code)
 await new Promise(r=>setTimeout(r,2300))
 const a=(await call()).agents.find(a=>a.id===id)
 const v={yes:true,round:1,revision:a.revision}
 await action('answer',v);await action('answer',v,400)
 d=await action('answer',{...v,round:2})
 assert.equal(d.incidents[0].stage,'Assigned')
 await action('start')
 await call({i:dest,id,op:'reportFix',note:'invalid',photo:'data:image/svg+xml;base64,XXXX'},400)
 await action('clear')
 await call({i:dest,id,op:'reportFix',note:'ok'})
 await call({op:'speed',value:60});await call({op:'pause',value:false})
 await new Promise(r=>setTimeout(r,1500));d=await call({op:'pause',value:true})
 assert.equal(d.recovery.mttr,30)
 assert.equal(d.recovery.attempts[0].after.charge,'30 s progress')
 assert.equal(d.recovery.downtime,d.elapsed)
 assert.equal(d.recovery.closed,1)
 const r=await call({op:'reset'})
 assert.equal(r.recovery.mttr,30)
 assert.equal(r.recovery.downtime,d.elapsed)
 console.log('PASS replay rollback, cancellation, stale checks, pack progress, invalid upload, closure, downtime and MTTR')
}
test().finally(()=>p.kill())
