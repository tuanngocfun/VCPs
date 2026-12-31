import test from 'node:test'
import assert from 'node:assert/strict'
import {envelope,summarize} from '../src/analysis.js'

test('Unsettled trials remain in the denominator',()=>{
  const result=summarize([5,2,2,null])
  assert.deepEqual(result.fractions,[0,.5,0,0,.25,0])
  assert.equal(result.unsettled,1)
  assert.equal(result.counts.reduce((a,b)=>a+b,0),3)
  assert.deepEqual(summarize([]).fractions,[0,0,0,0,0,0])
  assert.throws(()=>summarize([0]),RangeError)
})
test('Local waveform respects the manual offset and pads the end with silence',()=>{
  assert.deepEqual([...envelope([1,-.5,.25,0,-.125],2,.5,3,3)],[.5,.125,0])
})

test('Clip onsets keep isolated attacks and suppress silence and ringing',async()=>{
  const {onsets}=await import('../src/analysis.js')
  const signal=new Float32Array(1000)
  assert.deepEqual(onsets(signal,1000),[])
  signal[100]=1
  signal[122]=.9
  signal[350]=.04
  signal[500]=.3
  assert.deepEqual(onsets(signal,1000),[.1,.5])
})
