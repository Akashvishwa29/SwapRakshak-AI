let data,current,key='',writing=false,version=0
selected=Number(sessionStorage.swapStation??13)
const esc=t=>String(t).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const activeCase=c=>!['Closed','Archived'].includes(c.stage)
const label=c=>'INC-'+c.id+' · '+code(c.station)+' · '+c.stage
const original=render
render=function(){
 original()
 const all=data.incidents,live=all.filter(activeCase),c=live.find(x=>x.station===selected)
 sessionStorage.swapStation=selected
 current=c;assistant(c);showPlan(live)
 showEvidence($('proof'),data,selected)
 const m=data.recovery
 $('mttr').textContent='MTTR · '+(m.mttr===null?'Awaiting first verified fix':m.mttr+' s')
 $('durations').textContent=m.closed+' verified · '+m.failed+' reopened attempts · '+m.downtime+' s station downtime (simulated)'
 if($('durList').parentElement.open)$('durList').innerHTML=m.rows.slice().reverse().map(r=>'<p>INC-'+r.incident+' · '+r.stage+' · '+r.age+' s elapsed · '+r.downtime+' s down</p>').join('')
 const signature=JSON.stringify([selected,all,data.history,stations[selected].fault])
 if(signature!==key){
 // A different case can change during typing (dispatch, verification or reset).
 const desk=$('desk'),context=selected+'-'+(c?.id??'new')
 const preserve=desk.dataset.context===context
 const fields=['complaint','priority','repair','tech']
 const saved=preserve?fields.map(id=>[id,$(id)?.value]):[]
 const focus=preserve&&document.activeElement?.id
 const expanded=preserve&&$('complaint')?.closest('details').open
 desk.dataset.context=context
 key=signature
 const history=id=>data.history.filter(h=>h.incident===id).map(h=>`<div class="event"><time title="${h.stamp}">T+${h.seconds}s</time><b>${h.stage}</b><span>${esc(h.note)}</span></div>`).join('')
 const free=data.eligible[c?.id]||[]
 $('desk').innerHTML=`
 <div class="row"><h2>Incident desk · ${live.length} active</h2><select id="cases" aria-label="Active incidents"><option value="">Jump to incident</option>${live.map(x=>'<option value="'+x.station+'">'+label(x)+'</option>').join('')}</select></div>
 <hr><div class="row"><h2>${names[selected]} · ${c?label(c):'No active case'}</h2><b>${c?c.priority+' priority · '+(c.tech||'Unassigned'):''}</b></div>
 <p style="margin:10px 0">${c?esc(c.summary):'Report a problem here or inject a simulator fault above.'}</p>
 <div class="row" style="justify-content:flex-start">
 ${c&&['Open','Assigned','Reopened'].includes(c.stage)?'<select id="tech" aria-label="Technician">'+free.map(t=>'<option value="'+t.name+'">'+t.name+' · '+t.eta+' min</option>').join('')+'</select><button id="assign" '+(free.length?'':'disabled')+'>Assign technician</button>':''}
 ${c?.tech&&['Assigned','Reopened'].includes(c.stage)?'<button class="primary" id="start">Start repair</button>':''}
 ${c?.stage==='Repairing'?'<input id="repair" placeholder="Repair notes" maxlength="500" aria-label="Repair notes"><button class="primary" id="reportFix">Report fixed & verify</button>':''}
 </div>
 <p id="progress"></p>
 <p style="margin-top:7px">Clear the simulated fault in the inspector to model a repair. Reporting a fix starts a separate 30-second simulation check.</p>
 <details ${c?'':'open'}><summary>${c?'Add partner report · Hindi / Hinglish':'Report an incident'}</summary><br>
 <div class="row" style="justify-content:flex-start"><input id="complaint" maxlength="500" placeholder="Jaise: bijli chali gayi" aria-label="Complaint">
 ${!c?'<select id="priority" aria-label="Priority"><option>Normal</option><option>High</option><option>Critical</option></select>':''}
 <button id="report">Submit report</button></div></details>
 ${c?history(c.id):''}
 <details><summary>Closed and archived cases · ${all.length-live.length}</summary>${all.filter(x=>!activeCase(x)).map(x=>'<details><summary>'+label(x)+' · '+esc(x.summary)+'</summary>'+history(x.id)+'</details>').join('')||'<p>No past cases.</p>'}</details>`
 for(const [id,value] of saved){
  const field=$(id)
  if(field&&value!==undefined&&(!field.options||Array.from(field.options).some(o=>o.value===value)))field.value=value
 }
 if(expanded)$('complaint').closest('details').open=true
 if(fields.includes(focus))$(focus)?.focus({preventScroll:true})
 $('cases').onchange=e=>{if(e.target.value!=='')select(+e.target.value)}
 for(let op of ['assign','start','reportFix','report'])if($(op))$(op).onclick=()=>send(op,{value:$('tech')?.value,note:op==='report'?$('complaint').value:$('repair')?.value,priority:$('priority')?.value})
 }
 $('progress').textContent=c?.stage==='Verifying'?'Verification · '+(elapsed-c.started)+' / 30 simulated seconds'+(paused?' · Resume to continue':''):c?.stage==='Reopened'?'Verification interrupted or failed. Inspect evidence below and restart repair.':''
}
async function sync(body){
 if(writing)return
 let id=++version
 if(body)writing=true
 try{
 const r=await fetch('/api',body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
 const d=await r.json()
 if(id!==version)return
 if(!r.ok){alert(d.error);return}
 if(body?.op==='report'&&body.i===selected&&$('complaint')?.value===body.note)$('complaint').value=''
 if(body?.op==='release')$('review').value=''
 data=d;({stations,elapsed,events,paused,total}=d)
 $('speed').value=d.speed+'×'
 $('connection').textContent=''
 $('station').value=selected
 render()
 }catch(e){$('connection').textContent='Connection unavailable · Start server.js and reopen http://127.0.0.1:8743/';console.error(e)}
 finally{if(body)writing=false}
}
function send(op,args={}){if(data)return sync({op,i:selected,id:current?.id,...args})}
$('station').onchange=e=>select(+e.target.value)
$('filter').onchange=()=>render()
$('inject').onclick=()=>send('inject',{value:$('fault').value})
$('fix').onclick=()=>send('clear')
$('pause').onclick=()=>send('pause',{value:!paused})
$('speed').onchange=()=>send('speed',{value:parseInt($('speed').value)})
$('reset').onclick=()=>{if(confirm('Archive active cases and reset the network?'))send('reset')}
sync();setInterval(()=>sync(),1000)
function assistant(c){
 const a=data.agents.find(x=>x.id===c?.id),box=$('assistant')
 if(!a){box.hidden=true;return}
 box.hidden=false
 guided($('checks'),a,c,value=>send('answer',{value}))
 $('agentPhase').textContent=a.hazard?'Safety hold':a.phase
 $('summary').textContent='Reported · '+a.intent.label+(a.intent.count?' · '+a.intent.count+' chargers':'')+(a.intent.queue?' · Queue mentioned':'')
 $('diagnosis').textContent=a.cause?'Likely issue · '+a.cause:'Checking station signals…'
 $('observed').textContent=a.obs?.facts||'Reading telemetry…'
 $('guide').textContent=(a.mismatch?'Report aur readings match nahi karte. Symptom confirm karein. ':'')+(a.advice||'')
 $('confirmSym').hidden=a.phase!=='Needs clarification'
 $('safety').hidden=!a.hazard||c.stage!=='Repairing'
 $('escalate').disabled=!!c.tech
 $('escalate').textContent=c.tech?'Assigned · '+c.tech:'Escalate to technician'
 $('actions').innerHTML=a.steps.map(x=>'<div class="event"><time>'+new Date(x.time).toLocaleTimeString('en-GB')+'</time><b>'+esc(x.tool)+'</b><span>'+esc(x.msg)+'</span></div>').join('')
 if(box.dataset.id!==String(a.id)){$('review').value='';box.dataset.id=a.id}
}
$('refresh').onclick=()=>send('refresh')
$('clarify').onclick=()=>send('clarify',{value:$('symptom').value})
$('escalate').onclick=()=>send('escalate')
$('release').onclick=()=>send('release',{value:$('review').value})
const overlay=document.createElementNS('http://www.w3.org/2000/svg','svg')
overlay.setAttribute('class','routeoverlay')
overlay.setAttribute('viewBox','0 0 900 460')
overlay.setAttribute('preserveAspectRatio','none')
$('map').appendChild(overlay)
const row=(a,b)=>'<div class="row"><b>'+a+'</b><span>'+b+'</span></div>'
function showPlan(live){
 const {flow:f,forecast:fc,dispatchPlan:plan}=data
 const target=fc[selected],risk=fc.map((x,i)=>({...x,i})).filter(x=>x.eta!==null).sort((a,b)=>a.eta-b.eta)
 $('auto').textContent=f.auto?'Auto-routing on':'Auto-routing off'
 $('metrics').innerHTML=[[f.sent,'Redirects'],[f.trips.reduce((a,r)=>a+r.count,0),'In transit'],[f.arrived,'Arrived'],[f.cancelled,'Cancelled'],[f.unplaced,'Unplaced at last run'],[risk.length,'Stockout risk']].map(([v,l])=>'<div><b>'+v+'</b><small>'+l+'</small></div>').join('')
 $('stockTitle').textContent=code(selected)+' · '+names[selected]
 const when=x=>x.unavailable?'Service unavailable':x.eta===null?'No shortage within 60 min':x.eta===0?'Stock committed now':'Stockout in ~'+x.eta+' min'
 $('estimate').textContent=when(target)
 $('estimate').style.color=target.unavailable||target.eta!==null?'#b5442d':'#08785e'
 $('stockInfo').textContent=target.unavailable?'No new inbound routes accepted.':target.rate+' expected swaps/h · '+target.soon+' charges due in 20 min · '+target.held+' reserved · '+target.slots+' safe inbound slots'
 $('risks').innerHTML=risk.map(x=>row(code(x.i)+' · '+names[x.i],when(x))).join('')||'<p>No projected shortages at reporting stations.</p>'
 $('trips').innerHTML=f.trips.map(r=>row(code(r.from)+' → '+code(r.to),r.count+' drivers · '+r.km+' km · '+Math.ceil((r.due-elapsed)/60)+' min')).join('')||'<p>No drivers en route. Inject a demand surge to test the network.</p>'
 overlay.innerHTML=f.trips.map(r=>{
 const [x,y]=positions[r.from],[u,v]=positions[r.to]
 return '<path d="M'+x*9+' '+y*4.6+' L'+u*9+' '+v*4.6+'"/>'
 }).join('')
 $('dispatchAll').disabled=!plan.length
 const pending=live.filter(c=>!c.tech)
 $('dispatchInfo').textContent=pending.length?plan.length+' proposed · '+(pending.length-plan.length)+' awaiting suitable crew · Ranked by priority, queue and ETA.':'All active incidents have an assigned technician.'
 $('proposals').innerHTML=live.map(c=>{
 const t=plan.find(p=>p.id===c.id)
 return row(code(c.station)+' · '+c.priority,c.tech?'Assigned · '+c.tech:t?t.name+' · '+t.required+' · '+t.km+' km · '+t.eta+' min':'No qualified crew available')
 }).join('')
}
$('dispatchAll').onclick=()=>send('dispatchAll')
$('route').onclick=()=>send('route')
$('auto').onclick=()=>send('auto',{value:!data.flow.auto})

let playback
$('closeTour').onclick=()=>{clearInterval(playback);$('tour').hidden=true}
$('judge').onclick=async()=>{
 clearInterval(playback)
 $('tour').hidden=false;$('frames').textContent='Running scenario…'
 $('judge').disabled=true
 try{
  const r=await fetch('/tour'),result=await r.json()
  if(!r.ok)throw Error(result.error)
  const frames=result.frames
  $('frames').replaceChildren()
  function reveal(){
   const frame=frames.shift(),li=document.createElement('li')
   li.textContent=frame.title+' · '+frame.detail+' · T+'+frame.reading.at+'s'
   $('frames').append(li)
   if(!frames.length)clearInterval(playback)
  }
  playback=setInterval(reveal,1600);reveal()
 }catch(e){$('frames').textContent=e.message}
 finally{$('judge').disabled=false}
}
