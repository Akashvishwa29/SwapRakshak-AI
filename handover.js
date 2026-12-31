module.exports=function predict(s,c,{issues,stages,words,a,b}){
 if(!s.hold&&s.pack)return s.pack+' stopped charging on C01. Battery specialist review required. Case status '+c.stage+'.'
 const issue=issues.indexOf(s.hold?'Safety hold':s.fault||'No active equipment alarm')
 const stage=stages.indexOf(c.stage)
 if(issue<0||stage<0)return 'Review the current incident record.'
 const n=words.length,out=[]
 let prev=words.indexOf('<start>'),last=prev
 for(let step=0;step<50;step++){
  const rows=[issue,7+stage,12+(s.queue>=8?2:s.queue>0?1:0),15+prev,15+n+last]
  const h=a[0].map((_,j)=>Math.tanh(rows.reduce((sum,i)=>sum+a[i][j],0)/1000))
  const scores=words.map((_,j)=>h.reduce((sum,v,i)=>sum+v*b[i][j],0))
  prev=last
  last=scores.indexOf(Math.max(...scores))
  if(words[last]==='<end>')return out.join(' ')
  out.push(words[last])
 }
 throw Error('Draft unavailable. Review the readings.')
}
