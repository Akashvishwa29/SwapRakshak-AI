const vm=require('node:vm'),assert=require('node:assert/strict'),fs=require('node:fs')
let store={},tick
function start(){
 const context={window:{},console,Response,atob,btoa,structuredClone,initSqlJs:()=>require('sql.js')(),setInterval:f=>tick=f,sessionStorage:{getItem:k=>store[k],setItem:(k,v)=>store[k]=v}}
 const src=fs.readFileSync('docs/demo.js','utf8')
 vm.runInNewContext(src.slice(0,src.indexOf('let pipes='))+"async function infer(){return 'Charger failure'};"+src.slice(src.indexOf('const init=async')),context)
 return async(url='/api',b)=>{let r=await context.window.demoFetch(url,b?{method:'POST',body:JSON.stringify(b)}:{});let x=await r.json();assert.equal(r.status,200,x.error);return x}
}
;(async()=>{
 let call=start(),s=await call()
 assert.equal(s.stations.length,25)
 assert((await call('/summary',{i:13})).text.includes('Qwen draft'))
 tick();tick();tick()
 await call('/api',{op:'dispatchAll'})
 await call('/api',{op:'start',i:13,id:3})
 await call('/api',{op:'reportFix',i:13,id:3,note:'test'})
 tick();call=start();assert.equal((await call()).incidents[0].stage,'Reopened')
 await call('/api',{op:'start',i:13,id:3})
 await call('/api',{op:'clear',i:13,id:3})
 await call('/api',{op:'reportFix',i:13,id:3,note:'test'})
 tick();tick();tick();assert.equal((await call()).incidents[0].stage,'Closed')
 console.log('Pages simulation, session restore, dispatch, verification passed', (await call('/compare',{count:24,i:13})).trial.length)
})()
