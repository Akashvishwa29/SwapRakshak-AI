// Only the dedicated inference worker intercepts model downloads. No audio or
// incident text leaves this worker. Keep completed blocks across page changes.
const nativeFetch=self.fetch.bind(self)
const sizes={'encoder_model_quantized.onnx':92324809,'decoder_model_merged_quantized.onnx':156780950,'model_q4.onnx':786156820}
const block=8*1024*1024
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const progress=message=>postMessage({message})
let runtime,pipe,loaded={},last=0
const cachePromise=(async()=>{try{return await caches.open('swap-models-v1')}catch{return null}})()
async function weights(url,name){
 const cache=await cachePromise,size=sizes[name]
 let current=0,failures=0,reader,abort,alarm,rest=new Uint8Array()
 const watchdog=()=>{clearTimeout(alarm);alarm=setTimeout(()=>abort.abort(),45000)}
 function update(bytes){
  loaded[name]=bytes
  const done=Object.values(loaded).reduce((a,b)=>a+b,0)
  const total=name==='model_q4.onnx'?size:249105759
  if(Date.now()-last>300||done===total){
   last=Date.now()
   progress(done===total?'Preparing model…':'Loading model · '+Math.floor(done/total*100)+'% · '+Math.floor(done/1048576)+' / '+Math.ceil(total/1048576)+' MB')
  }
 }
 async function readBlock(length){
  if(!reader){
   abort=new AbortController();watchdog()
   const r=await nativeFetch(url+(current?'?resume='+current:''),{signal:abort.signal,headers:current?{Range:'bytes='+current+'-'}:{},cache:'no-store'})
   if(current?(r.status!==206||r.headers.get('content-range')!=='bytes '+current+'-'+(size-1)+'/'+size):r.status!==200)throw Error('Unexpected model range '+r.status)
   reader=r.body.getReader()
  }
  const data=new Uint8Array(length)
  let used=0
  while(used<length){
   if(!rest.length){
    watchdog()
    const part=await reader.read()
    if(part.done)throw Error('Incomplete model')
    rest=part.value
   }
   const take=Math.min(rest.length,length-used)
   data.set(rest.subarray(0,take),used);rest=rest.subarray(take);used+=take
   update(current+used)
  }
  clearTimeout(alarm)
  return data
 }
 const stream=new ReadableStream({
  async pull(controller){
   const length=Math.min(block,size-current),key=url+'?block='+current
   let data
   if(!reader&&cache){
    try{const hit=await cache.match(key);if(hit){const buf=await hit.arrayBuffer();if(buf.byteLength===length)data=new Uint8Array(buf)}}catch{}
   }
   while(!data){
    try{
     data=await readBlock(length)
     failures=0
     if(cache)try{await cache.put(key,new Response(data))}catch{}
    }catch(e){
     clearTimeout(alarm);abort?.abort();reader=null;rest=new Uint8Array()
     if(++failures>4){controller.error(Error('Download paused. Check your connection and retry.'));return}
     progress('Reconnecting · retry '+failures+' of 4 · keeping downloaded parts')
     await wait(1000*2**(failures-1))
    }
   }
   current+=length;update(current);controller.enqueue(data)
   if(current===size){controller.close();reader?.cancel().catch(()=>{})}
  },
  cancel(){clearTimeout(alarm);abort?.abort()}
 })
 return new Response(stream,{headers:{'Content-Length':String(size),'Content-Type':'application/octet-stream'}})
}
self.fetch=async(input,opts)=>{
 const url=String(input),name=url.split('/').pop()
 if(!url.startsWith('https://huggingface.co/'))return nativeFetch(input,opts)
 if(sizes[name])return weights(url,name)
 const cache=await cachePromise
 try{const old=await cache?.match(url);if(old)return old}catch{}
 for(let attempt=0;attempt<3;attempt++){
  try{
   let r=await nativeFetch(input,{...opts,signal:AbortSignal.timeout(35000)})
   if(r.status>=500||r.status===429)throw Error('Model service busy')
   if(r.ok&&cache)try{await cache.put(url,r.clone())}catch{}
   return r
  }catch(e){if(attempt===2)throw e;await wait(1500*(attempt+1))}
 }
}
onmessage=async({data:{kind,input}})=>{
 try{
  const speech=kind==='speech'
  if(!pipe){
   progress('Loading AI tools on this device…')
   runtime=await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js')
   runtime.env.allowLocalModels=false
   runtime.env.useBrowserCache=false
   runtime.env.backends.onnx.wasm.numThreads=1
   pipe=await runtime.pipeline(speech?'automatic-speech-recognition':'text-generation',speech?'Xenova/whisper-small':'onnx-community/Qwen2.5-0.5B-Instruct',{
    revision:speech?'2d67713f236afa48a18992566e7647f6ca848e13':'22942cb7d7ba4cc81bb4673549ca4d4614469b5e',device:'wasm',dtype:speech?'q8':'q4'
   })
  }
  progress(speech?'Transcribing Hindi on this device…':'Generating handover on this device…')
  const result=speech?(await pipe(input,{language:'hi',task:'transcribe',max_new_tokens:100})).text:
   (await pipe([{role:'system',content:'You summarize incident reports.'},{role:'user',content:'Rewrite in one short sentence. Do not add any facts. '+input}],{do_sample:false,max_new_tokens:60,repetition_penalty:1.12}))[0].generated_text.at(-1).content
  if(!result.trim())throw Error('No result')
  postMessage({result:result.trim()})
 }catch(e){console.error(e);postMessage({failure:true})}
}
