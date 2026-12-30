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
