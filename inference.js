const path=require('node:path')
let pipes={}
async function infer(kind,input){
 const {pipeline,env}=await import('@huggingface/transformers')
 env.allowRemoteModels=false
 env.localModelPath=path.join(__dirname,'models')+'/'
 const speech=kind==='speech'
 const pipe=await (pipes[kind]??=pipeline(speech?'automatic-speech-recognition':'text-generation',speech?'Xenova/whisper-small':'onnx-community/Qwen2.5-0.5B-Instruct',{dtype:speech?'q8':'q4',device:'cpu',session_options:{intraOpNumThreads:3}}))
 if(speech)return (await pipe(input,{language:'hi',task:'transcribe',max_new_tokens:100})).text.trim()
 const response=await pipe([{role:'system',content:'You summarize incident reports.'},{role:'user',content:"Rewrite in one short sentence. Do not add any facts. "+input}],{do_sample:false,max_new_tokens:85,repetition_penalty:1.12})
 return response[0].generated_text.at(-1).content.trim()
}
module.exports=infer
if(require.main===module)(async()=>{console.log(await infer('summary','Station BS-014. Reported charger failure. Five of eight chargers online. Verification pending.'));if(process.argv[2])console.log(await infer('speech',new Float32Array(require('fs').readFileSync(process.argv[2]).buffer)))})()
