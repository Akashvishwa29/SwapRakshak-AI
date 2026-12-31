"""Rebuild the tiny conditional next-word model. Development only, requires numpy."""
import json,itertools,numpy as np
from pathlib import Path
issues={
 'Power outage':'The station has lost power.',
 'Charger failure':'A charger fault is affecting this station.',
 'Network loss':'The station has lost its network connection.',
 'Battery shortage':'The station has reported a battery shortage.',
 'Demand surge':'Demand has risen at this station.',
 'Safety hold':'A safety hold is active.',
 'No active equipment alarm':'No equipment alarm is active.'}
stages={
 'Open':'The case needs an initial review.',
 'Assigned':'A technician has been assigned.',
 'Repairing':'Repair work is underway.',
 'Verifying':'The simulator is checking the repair.',
 'Reopened':'The incident has reopened for review.'}
loads=['','Drivers are waiting for service.','The queue has reached eight or more drivers.']
facts=list(itertools.product(issues,stages,range(3)))
sentences=[(issues[a]+' '+stages[b]+' '+loads[c]).split()+['<end>'] for a,b,c in facts]
words=sorted(set(['<start>']+sum(sentences,[])))
n=len(words)
X=[];Y=[]
for k,s in enumerate(sentences):
 a,b,c=facts[k]
 context=['<start>']*2
 for word in s:
  X.append([list(issues).index(a),len(issues)+list(stages).index(b),12+c,15+words.index(context[-2]),15+n+words.index(context[-1])])
  Y.append(words.index(word))
  context.append(word)
X=np.array(X);Y=np.array(Y)
rng=np.random.default_rng(42)
a=rng.normal(0,.13,(15+2*n,32));b=rng.normal(0,.13,(32,n))
for epoch in range(1600):
 h=np.tanh(a[X].sum(axis=1))
 z=h@b
 if epoch%20==0 and np.all(z.argmax(1)==Y) and np.min(np.sort(z,axis=1)[:,-1]-np.sort(z,axis=1)[:,-2])>1:break
 p=np.exp(z-z.max(axis=1,keepdims=True));p/=p.sum(axis=1,keepdims=True);p[np.arange(len(Y)),Y]-=1
 da=np.zeros_like(a);g=(p@b.T)*(1-h*h)
 for col in X.T:np.add.at(da,col,g)
 a-=.004*da;b-=.004*(h.T@p)
assert np.all(z.argmax(1)==Y)
def pack(w):return np.rint(w*1000).astype(int).tolist()
Path(__file__).with_name('handover.json').write_text(json.dumps(dict(issues=list(issues),stages=list(stages),words=words,a=pack(a),b=pack(b)),separators=(',',':')))
print('Training contexts',len(facts),'epochs',epoch)
