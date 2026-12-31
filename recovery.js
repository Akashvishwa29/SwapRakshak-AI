// Shared by field portals and the operations dashboard.
function guided(box,a,c,answer){
 const view=JSON.stringify([a?.id,a?.revision,a?.question,a?.reason,a?.retry,c?.stage,c?.tech,a?.phase])
 if(box.dataset.view===view)return
 box.dataset.view=view;box.replaceChildren()
 box.hidden=!a
 if(!a)return
 const line=(tag,text)=>{const node=document.createElement(tag);node.textContent=text;box.append(node);return node}
 if(a.obs)line('p',a.obs.facts)
 if(a.reason){
  line('b',a.confidence==null?'Safety override':'Diagnosis confidence · '+a.confidence+'/100')
  line('p',a.reason)
  if(a.confidence!=null)line('small','Rule-based score, not a probability. 90 = agreement, 60 = readings only, 35 = conflict, 20 = no signal.')
 }
 if(a.retry&&!c.tech)line('p','Waiting for a qualified technician. Dispatch will retry automatically.')
 if(c.tech)line('p','Assigned · '+c.tech)
 if(a.hazard||!a.question||c.tech)return
 line('p','Dashboard only · Do not touch equipment.')
 line('b',a.question)
 const row=line('div','');row.className='row'
 for(const yes of [true,false]){
  const btn=document.createElement('button')
  btn.textContent=yes?'Yes · हाँ':'No · नहीं';btn.id=yes?'checkYes':'checkNo'
  btn.onclick=async()=>{
   for(const b of row.children)b.disabled=true
   try{await answer({yes,round:a.round,revision:a.revision})}
   finally{for(const b of row.children)b.disabled=false}
  }
  row.append(btn)
 }
}
function showEvidence(box,d,i){
 const c=d.incidents.find(x=>x.station===i)
 const rec=d.recovery.rows.find(x=>x.incident===c?.id)
 box.hidden=!rec
 if(!rec)return
 const attempts=d.recovery.attempts.filter(x=>x.incident===c.id)
 const sig=JSON.stringify([c.id,c.stage,attempts.map(a=>[a.id,a.outcome])])
 if(box.dataset.sig===sig)return
 box.dataset.sig=sig
 const latest=attempts[0],before=rec.before,after=latest?.after
 const rows=[['Simulated time','at'],['Alarm','alarm'],['Channels online','channels'],['Batteries ready','ready'],['Power','power'],['Heartbeat','heartbeat'],['Stalled pack','pack'],['C01 test','charge']]
 const fmt=(s,k)=>!s?'—':s[k]==null?(k==='pack'?'None':'Unknown'):esc(String(s[k]))+(k==='at'?' s':'')
 box.innerHTML='<h2>Repair evidence · INC-'+c.id+'</h2><p>'+esc(c.stage)+' · Latest verification attempt</p>'+
 '<table><thead><tr><th>Signal</th><th>At intake</th><th>After test</th></tr></thead><tbody>'+rows.map(([label,k])=>'<tr><td>'+label+'</td><td>'+fmt(before,k)+'</td><td>'+fmt(after,k)+'</td></tr>').join('')+'</tbody></table>'+
 attempts.map(a=>'<p><b>'+esc(a.outcome)+'</b> · '+esc(a.tech)+' · T+'+a.at+'s<br>'+esc(a.note)+'</p>'+(a.photo?'<img style="width:100%;max-width:350px" alt="Technician repair attachment" src="'+a.photo+'">':'')).join('')
}
function driverAlerts(box,d,i,ticket){
 const s=d.stations[i],forecast=d.forecast[i],trip=d.flow.trips.find(x=>x.ticket===ticket)
 const prior=d.flow.notices?.find(x=>x.ticket===ticket)
 const incident=d.incidents.find(x=>x.station===i)
 const lines=[]
 if(s.hold||s.fault||!s.ready)lines.push((s.hold?'Safety hold':s.fault||'No charged batteries')+' · Check alternatives before travelling.')
 else if(incident?.stage==='Closed')lines.push('Service verified at '+key(i)+'.')
 else if(incident&&incident.stage!=='Archived')lines.push('Open incident · Awaiting service verification.')
 if(forecast.eta!=null&&forecast.eta<=20)lines.push('Stockout risk in about '+forecast.eta+' min.')
 if(!trip&&prior)lines.push(key(prior.to)+' · '+prior.status)
 if(d.paused)lines.push('Simulation paused.')
 const message=lines.join(' ')
 box.hidden=!message
 if(box.textContent!==message)box.textContent=message
}
async function repairPhoto(file){
 if(!file)return null
 if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>8*1024*1024)throw Error('Choose a JPEG, PNG or WebP up to 8 MB.')
 const url=URL.createObjectURL(file),image=new Image()
 try{
  image.src=url;await image.decode()
  const canvas=document.createElement('canvas')
  for(const limit of [640,440,320,220]){
   const scale=Math.min(1,limit/Math.max(image.naturalWidth,image.naturalHeight))
   canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale))
   canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height)
   const data=canvas.toDataURL('image/jpeg',.72)
   if(data.length<=64000)return data
  }
  throw Error('Please choose a smaller photo.')
 }finally{URL.revokeObjectURL(url)}
}
