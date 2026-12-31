 const correction=document.createElement('button')
 correction.hidden=true;correction.id='correction'
 $('text').after(correction)
 correction.onclick=()=>{
  $('text').value=$('text').value.replace(/चार्ज कम नहीं कर/g,'चार्जर काम नहीं कर')
  correction.hidden=true
 }
 $('text').addEventListener('input',()=>correction.hidden=true)
 const quick=$('quick'),Speech=window.SpeechRecognition||window.webkitSpeechRecognition
 const fallback='Use the Hindi mic on your keyboard, type, or open the local audio option below.'
 if(!Speech){quick.disabled=true;$('hint').textContent=fallback}
 bind('sample',()=>{correction.hidden=true;$('text').value='चार्जर काम नहीं कर रहा है';tell('Example only · Review before submitting.')})
 bind('quick',async()=>{
  const r=new Speech()
  r.lang='hi-IN';r.continuous=true;r.interimResults=true
  lock(true)
  let done=false,track,silence,words=""
  const timeout=setTimeout(()=>{finish(words);r.abort()},30000)
  function finish(text){
   if(done)return
   done=true;clearTimeout(silence);track?.stop();clearTimeout(timeout);lock(false)
   if(text){
    correction.hidden=!text.includes('चार्ज कम नहीं कर')
    correction.textContent='Did you mean “चार्जर काम नहीं कर…”? Apply correction'
    $('text').value=($('text').value+' '+text).trim();tell('Review the transcript before sending.')}
   else tell('Browser dictation unavailable or no speech heard. '+fallback)
  }
  r.onresult=e=>{
   if(done)return
   words=Array.from(e.results,x=>x[0].transcript.trim()).join(' ')
   tell('Listening · '+words)
   clearTimeout(silence)
   silence=setTimeout(()=>r.stop(),1800)
  }
  r.onerror=r.onend=()=>finish(words)
  tell('Listening · हिंदी में बोलें')
  try{
   if(navigator.mediaDevices && /Chrome\//.test(navigator.userAgent)){
    const stream=await navigator.mediaDevices.getUserMedia({audio:true})
    track=stream.getAudioTracks()[0]
    if(done)return track.stop()
    r.start(track)
   }else r.start()
  }catch{finish()}
 })
