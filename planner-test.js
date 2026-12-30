const assert=require('node:assert/strict'),m=require('./model'),p=require('./planner')
const techs=['Priya','Aman','Kabir','Neha','Dev','Zoya','Ali','Meera']
m.reset()
let n=m.snapshot(),cases=n.stations.map(s=>({id:s.i,station:s.i,priority:s.i===24?'Critical':'Normal',summary:'Power outage'}))
const result=p.dispatch(n,cases,techs)
assert.equal(result.length,new Set(result.map(t=>t.name)).size)
assert(result.some(t=>t.id===24))
assert(result.every(t=>t.qualified))
assert.equal(p.forecast({ready:3,queue:0,next:60,jobs:[],fault:''}).eta,10)
assert.equal(p.forecast({ready:3,queue:0,next:60,jobs:[40],fault:''},1).eta,10)
assert.equal(p.forecast(n.stations[12]).unavailable,true)
function count(){return n.stations.reduce((a,s)=>a+s.queue,0)+n.flow.trips.reduce((a,r)=>a+r.count,0)+m.snapshot().total}
m.apply(13,'Demand surge')
let initial=count()
p.route(n,m.log,true)
assert.equal(count(),initial)
assert(n.flow.trips.length>=2)
console.log('Initial surge',n.flow.sent,'redirects across',n.flow.trips.length,'stations')
let t=n.flow.trips[0]
m.apply(t.to,'Power outage')
p.route(n,m.log,true)
assert.equal(n.flow.cancelled,t.count)
assert(!n.flow.trips.some(r=>r.to===t.to))
assert.equal(count(),initial)
for(let i of [0,3,6,9,15,17,24])m.apply(i,'Demand surge')
let expected=count()
for(let j=0;j<7200;j++){
 expected+=n.stations.filter(s=>s.next<=1).length
 m.tick();n=m.snapshot();p.route(n,m.log)
 assert.equal(count(),expected)
 assert.equal(n.flow.sent,n.flow.arrived+n.flow.cancelled+n.flow.trips.reduce((a,r)=>a+r.count,0))
 assert(n.stations.every(s=>s.queue>=0&&s.ready>=0))
 if(j%30===29){
 let view=p.overview(n)
 for(let r of n.flow.trips){
 assert(r.km<=10&&!n.stations[r.to].fault)
 assert(view[r.to].held<=8)
 }
 }
}
console.log('2h stress test',expected,'drivers',n.flow.sent,'redirected',n.flow.arrived,'arrived',n.flow.cancelled,'cancelled')
for(let s of n.stations)s.fault='Network loss'
p.route(n,m.log,true)
assert.equal(count(),expected);assert.equal(n.flow.trips.length,0);assert(n.flow.unplaced>0)
console.log('PASS dispatch, forecast, conservation, cancellation, total outage')
