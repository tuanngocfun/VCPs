import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'

test('Published dashboard scores follow from all 48 rows with unsettled trials retained',()=>{
  const lines=readFileSync(new URL('../trials128.csv',import.meta.url),'utf8').trim().split('\n')
  const bySeed=new Map()
  let score=0, baseline=0, correct=0, ties=0, unresolved=0
  for(const line of lines.slice(1)){
    const [seed,motion,face,...votes]=line.split(',')
    const counts=votes.map(Number)
    assert.equal(counts.length,7)
    assert.equal(counts.reduce((s,n)=>s+n,0),128)
    const index=face==='unsettled'?6:Number(face)-1
    const brier=counts.reduce((s,n,i)=>s+(n/128-Number(index===i))**2,0)
    const equal=index===6?7/6:5/6
    const group=bySeed.get(seed)??new Map()
    assert.ok(!group.has(motion))
    group.set(motion,brier-equal)
    bySeed.set(seed,group)
    score+=brier
    baseline+=equal
    unresolved+=counts[6]
    const faces=counts.slice(0,6)
    const best=Math.max(...faces)
    if(faces.indexOf(best)===index) correct++
    if(faces.filter(c=>c===best).length>1) ties++
  }
  assert.equal(bySeed.size,16)
  let wins=0
  for(const group of bySeed.values()){
    assert.deepEqual([...group.keys()].sort(),['gentle','linear','swirl'])
    if([...group.values()].reduce((a,b)=>a+b,0)<0) wins++
  }
  assert.deepEqual([wins,correct,ties,unresolved],[6,8,6,29])
  assert.deepEqual([score,baseline].map(v=>(v/48).toFixed(5)),['0.85818','0.84028'])
})
