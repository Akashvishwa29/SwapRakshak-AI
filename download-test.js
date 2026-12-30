// Exercise a mid-transfer socket failure, a cached replay and an offline reload.
const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict')
const bytes=8*1024*1024,store=new Map(),calls=[]
const file=new Uint8Array(bytes+100).fill(4)
file[bytes+5]=21
const context={caches:{open:async()=>({put:async(k,r)=>store.set(k,r),match:async k=>store.get(k)?.clone()})},
 self:{fetch:async(url,opts)=>{
 const range=opts.headers.Range;calls.push(range)
 if(!range){
 let sent=false
 return new Response(new ReadableStream({pull(controller){
 if(sent)controller.error(Error('Lost connection'))
 else {sent=true;controller.enqueue(file.slice(0,bytes))}
 }}))
 }
 return new Response(file.slice(bytes),{status:206,headers:{'Content-Range':'bytes '+bytes+'-'+(file.length-1)+'/'+file.length}})
 }},setTimeout,clearTimeout,AbortController,Response,ReadableStream,Uint8Array,postMessage:()=>{}}
vm.runInNewContext(fs.readFileSync('ai-worker.js','utf8')+';sizes.test='+file.length,context)
async function verify(){
 const r=await context.weights('https://example.invalid/test','test')
 assert.deepEqual(new Uint8Array(await r.arrayBuffer()),file)
}
;(async()=>{
 await verify();assert.deepEqual(calls,[undefined,'bytes='+bytes+'-'])
 await verify();assert.equal(calls.length,2)
 store.delete('https://example.invalid/test?block='+bytes)
 await verify();assert.equal(calls[2],'bytes='+bytes+'-')
 console.log('PASS reconnect, cache replay, partial cache resume')
})()
