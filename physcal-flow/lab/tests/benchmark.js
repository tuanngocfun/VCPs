// Manual CPU-only exploratory benchmark. Run from lab/ with node tests/benchmark.js.
import assert from 'node:assert/strict'
import {simulate} from '../src/physics.js'

const motions = ['swirl', 'linear', 'gentle']
const groups = 16
const samples = Number(process.argv[2] ?? 32)
assert.ok([32,128].includes(samples), 'Use 32 or 128 trials')
const firstSeed = 2026123100
const uniform = [1/6, 1/6, 1/6, 1/6, 1/6, 1/6, 0]

function brier(probabilities, outcome) {
  assert.ok(Math.abs(probabilities.reduce((a,b)=>a+b,0) - 1) < 1e-10)
  return probabilities.reduce((sum,p,i) => sum + (p - Number(i === outcome)) ** 2, 0)
}

// Index 6 records an unresolved simulation separately and preserves all mass.
function indexOf(face) {
  assert.ok(face === null || (Number.isInteger(face) && face >= 1 && face <= 6))
  return face === null ? 6 : face - 1
}

function run(seed,preset) {
  const counts = Array(7).fill(0)
  for (let trial=1; trial<=samples; trial++) {
    const roll = simulate({seed,preset,trial})
    counts[indexOf(roll.face)]++
  }
  const probability = counts.map(n => n / samples)
  // Evaluate against the nominal simulation only after deriving the forecast.
  const reference = simulate({seed,preset,trial:0}).face
  const actual = indexOf(reference)
  const score = brier(probability,actual)
  const baseline = brier(uniform,actual)
  const settled = samples - counts[6]
  const conditional = actual < 6 && settled > 0
    ? brier(counts.slice(0,6).map(n => n / settled), actual)
    : null
  return {seed,preset,counts,reference,score,baseline,delta:score-baseline,conditional}
}

function mean(xs) {
  return xs.length ? xs.reduce((s,x) => s+x,0) / xs.length : null
}

function summary(rows) {
  const conditional = rows.map(r => r.conditional).filter(v => v !== null)
  return {
    references:rows.length, unresolvedReferences:rows.filter(r => r.reference === null).length,
    trials:samples*rows.length, unresolvedTrials:rows.reduce((s,r) => s + r.counts[6],0),
    ensemble:mean(rows.map(r => r.score)), uniform:mean(rows.map(r => r.baseline)),
    difference:mean(rows.map(r => r.delta)),
    settledOnlyN:conditional.length, settledOnlyBrier:mean(conditional),
  }
}

const rows = []
const paired = []
console.log(JSON.stringify({node:process.version,firstSeed,groups,motions,samples}))
for (let g=0; g<groups; g++) {
  const group = motions.map(p => run(firstSeed + g, p))
  rows.push(...group)
  paired.push(mean(group.map(r => r.delta)))
  console.log(JSON.stringify(group))
}
const average = mean(paired)
const se = Math.sqrt(paired.reduce((s,x) => s + (x-average)**2,0) / (groups*(groups-1)))
const byMotion = Object.fromEntries(motions.map(p => [p,summary(rows.filter(r => r.preset === p))]))
console.log(JSON.stringify({byMotion,overall:summary(rows),pairedSeedSE:se,
  groupsBeatingUniform:paired.filter(x => x < 0).length},null,2))
