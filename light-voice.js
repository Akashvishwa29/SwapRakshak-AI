let speechPack
async function loadHindi(){
 if(!window.Vosk)await new Promise((resolve,reject)=>{
  const script=document.createElement('script')
  script.src='./vosk.js';script.onload=resolve;script.onerror=reject
  document.head.append(script)
 })
 const cache=await window.caches?.open('swap-hi-022').catch(()=>null)
 let count=0
 const parts=await Promise.all(['aa','ab','ac','ad','ae','af'].map(async suffix=>{
  const url='https://raw.githubusercontent.com/Akashvishwa29/SwapRakshak-AI/eea9dbba5ed1d5cc41d1042713396f6754e862f7/voice-pack/hindi-'+suffix
  const saved=await cache?.match(url).catch(()=>null)
  const response=saved||await fetch(url,{signal:AbortSignal.timeout?.(90000)})
  const data=await response.blob()
  if(!response.ok||data.size!==(suffix==='af'?2513860:8388608))throw Error('Incomplete pack')
  if(!saved)await cache?.put(url,new Response(data)).catch(()=>{})
  document.getElementById('notice').textContent='Preparing Hindi · '+(++count)+'/6'
  return data
 }))
 const url=URL.createObjectURL(new Blob(parts,{type:'application/gzip'}))
 try{return await Vosk.createModel(url,-1)}finally{URL.revokeObjectURL(url)}
}
async function infer(_,samples){
 let model
 try{model=await (speechPack??=loadHindi())}
 catch{speechPack=null;throw Error('Hindi pack download failed. Retry on Wi-Fi or use keyboard dictation.')}
 const rec=new model.KaldiRecognizer(16000)
 try{return await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('No clear speech detected. Try again.')),15000)
  const segments=[]
  let final=false
  function flush(){
   if(!final){final=true;rec.retrieveFinalResult()}
  }
  rec.on('partialresult',flush)
  rec.on('result',m=>{
   if(m.result.text)segments.push(m.result.text)
   if(!final)return flush()
   clearTimeout(timer)
   if(segments.length)resolve(segments.join(' '))
   else reject(Error('No clear speech detected.'))
  })
  rec.acceptWaveformFloat(samples,16000)
 })}finally{rec.remove()}
}
