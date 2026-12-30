let pipes={}
function infer(kind,input){
 return new Promise((resolve,reject)=>{
  const worker=pipes[kind]??=new Worker('./ai-worker.js',{type:'module'})
  let timeout
  const fail=()=>{
   clearTimeout(timeout);worker.terminate();delete pipes[kind]
   reject(Error('AI interrupted. Check the connection and retry. Text mode is available.'))
  }
  const arm=()=>{clearTimeout(timeout);timeout=setTimeout(fail,180000)}
  worker.onerror=fail
  worker.onmessage=({data})=>{
   if(data.message){arm();document.getElementById('notice').textContent=data.message;return}
   if(data.failure)return fail()
   clearTimeout(timeout);resolve(data.result)
  }
  arm();worker.postMessage({kind,input})
 })
}
