const assert=require('node:assert/strict'),fs=require('node:fs')
const origin='http://127.0.0.1:18744'
const p=require('node:child_process').spawn(process.execPath,[__dirname+'/server.js'],{env:{...process.env,PORT:'18744',DB:':memory:'},stdio:['ignore','pipe','inherit']})
async function call(route,body,expected=200){
 let r=await fetch(origin+route,{method:'POST',headers:{Origin:origin,'Content-Type':Buffer.isBuffer(body)?'application/octet-stream':'application/json'},body:Buffer.isBuffer(body)?body:JSON.stringify(body)})
 let x=await r.json();assert.equal(r.status,expected,x.error);return x
}
p.stdout.once('data',async()=>{try{
 await call('/api',{op:'pause',value:true})
 for(let role of ['partner','driver','technician','lab']){
 const html=await (await fetch(origin+'/'+role)).text()
 new Function(html.split('<script>')[1].split('</script>')[0])
 }
 assert.deepEqual((await call('/compare',{i:13,count:24})).trial,require('./benchmark.json'))
 let to=(await call('/options',{i:13})).options[0].i
 const r={op:'reserve',ticket:'123456789',i:13,to}
 await call('/api',{...r,range:0},400)
 await call('/api',r);await call('/api',r,400)
 await call('/speech',Buffer.alloc(45000),400)
 console.log('All four pages, comparison, booking and silence checks passed')
 if(process.argv[2]){
 console.log(await call('/speech',fs.readFileSync(process.argv[2])))
 let draft=(await call('/summary',{i:13})).text;console.log(draft);assert(draft.startsWith("Qwen draft"));assert(draft.includes('5 of 8 chargers available. 17 batteries ready.'))
 }
 }finally{p.kill()}})
