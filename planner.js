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
