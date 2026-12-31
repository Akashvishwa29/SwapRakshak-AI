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
