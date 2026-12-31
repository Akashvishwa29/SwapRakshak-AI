// Package the existing recovery engine for GitHub Pages. No local DB, logs or model weights are copied.
const fs=require('node:fs')
const read=f=>fs.readFileSync(f,'utf8'),out=(f,s)=>fs.writeFileSync('docs/'+f,s)
fs.mkdirSync('docs',{recursive:true})
for(const f of ['sql-wasm.js','sql-wasm.wasm'])fs.copyFileSync('node_modules/sql.js/dist/'+f,'docs/'+f)
fs.copyFileSync('node_modules/sql.js/LICENSE','docs/sql-license.txt')
out('.nojekyll','')
out('recovery.js',read('recovery.js'))
let src=read('server.js')
let backend=src.slice(src.indexOf('db.exec('),src.indexOf('http.createServer')).replace("PRAGMA journal_mode=WAL;","").replace("setInterval(()=>{transact","setInterval(()=>{transact").replace("advance()})},1000)","advance()});persist()},1000)")
let modules=['planner','model','agent','compare'].map(name=>'factories["./'+name+'"]=function(module){\n'+read(name+'.js')+'\n}').join('\n')
const infer='const predict=('+require('./handover').toString()+'),compact='+read('handover.json')+'\n'+read('light-voice.js')
let features=read('features.js')
features=features.slice(0,features.indexOf(' const issue='))+" text=(s.pack?'Pack status · ':'Local AI draft · ')+predict(s,c,compact)+'\\n\\nSimulator readings · '+facts\n"+features.slice(features.indexOf('\n }\n return res.end(JSON.stringify({text}))'))
out('demo.js',`(()=>{
const factories={},cache={}
function require(name){if(!cache[name]){let m={exports:{}};factories[name](m);cache[name]=m.exports}return cache[name]}
${modules}
const sim=require('./model'),planner=require('./planner'),compare=require('./compare')
${infer}
const init=async()=>{
const SQL=await initSqlJs({locateFile:f=>'./'+f})
const key='swaprakshak-v1'
let saved=sessionStorage.getItem(key)
const raw=new SQL.Database(saved?Uint8Array.from(atob(saved),c=>c.charCodeAt(0)):undefined)
function persist(){
 const a=raw.export();let b=''
 for(let i=0;i<a.length;i+=16384)b+=String.fromCharCode(...a.subarray(i,i+16384))
 try{sessionStorage.setItem(key,btoa(b))}catch{document.title='Storage full · Reset demo'}
}
const db={exec:q=>raw.run(q),prepare(q){
 function rows(...args){let stmt=raw.prepare(q),a=[];try{stmt.bind(args);while(stmt.step())a.push(stmt.getAsObject());return a}finally{stmt.free()}}
 return {get:(...args)=>rows(...args)[0],all:rows,run(...args){raw.run(q,args);return {lastInsertRowid:raw.exec('SELECT last_insert_rowid()')[0].values[0][0]}}}
}}
${backend}
let busy=false
return async(url,opts={})=>{
 const audio=url==='/speech',b=audio?{}:JSON.parse(opts.body||'{}')
 const json=v=>new Response(JSON.stringify(v))
 if(url==='/api'){
 if(opts.method==='POST'){transact(()=>{act(b);syncHolds()});persist()}
 return json(state())
 }
 if(url==='/tour')return json({frames:tour()})
 if(url==='/benchmark.json')return json(${read('benchmark.json')})
 const n=sim.snapshot(),s=n.stations[b.i],req={url},cases=active(),res={end:x=>new Response(x)}
 const buf=opts.body,len=buf?.byteLength
 ${features.slice(features.indexOf(" if(req.url==='/compare')"),features.lastIndexOf('\n}'))}
}
}
// A restored tab must read the latest database before its timer writes again.
window.addEventListener?.('pageshow',e=>{if(e.persisted)location.reload()})
let ready=init()
window.demoFetch=async(...args)=>{try{return await (await ready)(...args)}catch(e){console.error(e);return new Response(JSON.stringify({error:e.message}),{status:400})}}
})()`)
out('ui.js',read('ui.js').replace("fetch('/tour')","demoFetch('/tour')").replace("fetch('/api'","demoFetch('/api'").replace('Connection unavailable · Start server.js and reopen http://127.0.0.1:8743/','Demo unavailable. Enable browser storage and reload.'))
for(let role of ['index','partner','technician','driver','lab']){
 let page=read(role==='index'?'index.html':'portal.html').replace('src="/ui.js"','src="./ui.js"').replaceAll('href="/','href="./').replace(/href="\.\/(partner|driver|lab|technician)"/g,'href="./$1.html"').replace('location.pathname.slice(1)',JSON.stringify(role)).replace('await fetch(url','await demoFetch(url').replace('<script>','<script src="./sql-wasm.js"></script><script src="./demo.js"></script><script>').replace('<main>','<main><p style="margin:0 0 14px;color:#284971">Judge sandbox · Synthetic data stays in this tab. Use the links here to switch roles. Use fictional reports only.</p>').replace("localStorage.tripId","sessionStorage.tripId").replaceAll('localStorage.tripId','sessionStorage.tripId')
 page=page.replace('Draft handover with Qwen','Generate handover · instant').replace('<textarea id="draft"','<small>Compact neural model · Runs in this tab</small><textarea id="draft"')
 .replace('<button id="mic">','<button id="quick">Speak Hindi · हिंदी बोलें</button> <button id="sample">Try example</button><p id="hint">No model download. Your browser may send speech to its recognition service. Use fictional reports.</p><details><summary>Local Hindi mic or audio upload · optional 48 MB pack</summary><button id="mic">')
 .replace('Check the text before sending.</p>','Pack cached if storage allows.</p></details><p>Check the text before sending.</p>')
 .replace("['station','audio'", "['quick','sample','station','audio'")
 .replace('$(id).disabled=b', "$(id).disabled=b||(id==='quick'&&!Speech)")
 .replace("$('station').disabled=$('audio')", "$('quick').disabled=$('sample').disabled=$('station').disabled=$('audio')")
 .replace(' async function transcribe(blob)',read('quick.js')+'\n async function transcribe(blob)')
 out(role+'.html',page)
}
