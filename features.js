const infer=require('./inference'),compare=require('./compare'),planner=require('./planner')
let busy=false
module.exports=async function features(req,res,n,cases,host){
 if(req.method!=='POST'||req.headers.origin!=='http://'+host)throw Error('Local requests only')
 const audio=req.url==='/speech'
 let chunks=[],len=0
 for await(let chunk of req){len+=chunk.length;if(len>(audio?1920000:2048))throw Error('Limit audio to 30 s');chunks.push(chunk)}
 const buf=Buffer.concat(chunks)
 const b=audio?{}:JSON.parse(buf.toString())
 if(!audio&&(!Number.isInteger(b.i)||!n.stations[b.i]))throw Error('Choose a station')
 const s=n.stations[b.i]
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
