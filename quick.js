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
 const keyboard=document.createElement('button')
 keyboard.textContent='Use keyboard mic or type · लिखें'
 keyboard.onclick=()=>{
  $('text').focus()
  tell('Choose Hindi on your keyboard and tap its mic, or type your complaint.')
 }
 $('text').lang='hi-IN'
 $('hint').after(keyboard)
 const stopVoice=document.createElement('button')
 stopVoice.textContent='Stop listening · रोकें'
 stopVoice.hidden=true
 quick.after(stopVoice)
 if(!Speech){quick.disabled=true;$('hint').textContent=fallback}
 bind('sample',()=>{correction.hidden=true;$('text').value='चार्जर काम नहीं कर रहा है';tell('Example only · Review before submitting.');$('text').scrollIntoView({block:'center'})})
 bind('quick',async()=>{
  let r
  try{r=new Speech()}catch{return tell(fallback)}
  r.lang='hi-IN';r.continuous=true;r.interimResults=true
  lock(true)
  let done=false,track,silence,words="",grace
  stopVoice.hidden=false
  stopVoice.onclick=stop
  function stop(){
   if(done)return
   clearTimeout(silence)
   clearTimeout(grace)
   grace=setTimeout(cancel,1200)
   try{r.stop()}catch{cancel()}
  }
  function cancel(){
   if(done)return
   finish(words)
   try{r.abort()}catch{}
  }
  window.addEventListener('pagehide',cancel)
  const timeout=setTimeout(cancel,30000)
  function finish(text){
   if(done)return
   done=true;stopVoice.hidden=true;stopVoice.onclick=null;clearTimeout(grace)
   window.removeEventListener('pagehide',cancel)
   clearTimeout(silence);track?.stop();clearTimeout(timeout);lock(false)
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
   silence=setTimeout(stop,2300)
  }
  r.onend=()=>finish(words)
  r.onerror=e=>{
   if(done)return
   finish(words)
   if(!words&&['not-allowed','service-not-allowed'].includes(e.error))tell('Speech permission unavailable. '+fallback)
  }
  tell('Listening · हिंदी में बोलें')
  try{
   if(!/Android/.test(navigator.userAgent) && navigator.mediaDevices && /Chrome\//.test(navigator.userAgent)){
    const stream=await navigator.mediaDevices.getUserMedia({audio:true})
    track=stream.getAudioTracks()[0]
    if(done)return track.stop()
    r.start(track)
   }else r.start()
  }catch{finish(words)}
 })
