const assert=require('node:assert/strict'),{classify}=require('./agent')
for(let [t,l] of Object.entries({'बिजली चली गई':'Power outage','नेटवर्क नहीं है':'Network loss','battery khatam':'Battery shortage','line lagi hai':'Demand surge','चार्जर काम नहीं कर रहे':'Charger failure','battery charge nahi ho rahi':'Pack not charging','charger se dhua aa raha hai':'Safety alert','xyz':'Unclear'}))assert.equal(classify(t).label,l,t)
assert.deepEqual(classify('teen charger kaam nahi kar rahe aur line lagi hai'),{label:'Charger failure',count:3,queue:true})
console.log('9 intake tests passed')
