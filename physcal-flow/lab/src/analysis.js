// Trial 0 is never included in the empirical distribution.
export function summarize(faces) {
  const counts = Array(6).fill(0)
  let unsettled = 0
  for (const f of faces) {
    if (f === null) unsettled++
    else if (Number.isInteger(f) && f>=1 && f<=6) counts[f-1]++
    else throw new RangeError("Invalid top face")
  }
  return {counts, unsettled, fractions: counts.map(n=>n / (faces.length || 1))}
}

export function envelope(samples, sampleRate, offset, span, bins) {
  const start = Math.round(offset * sampleRate)
  const width = span * sampleRate / bins
  const values = new Float32Array(bins)
  for (let i=0;i<bins;i++) {
    const a = start + Math.floor(i * width)
    const b = Math.min(samples.length,start + Math.floor((i+1) * width))
    for (let j=a;j<b;j++) values[i] = Math.max(values[i],Math.abs(samples[j]))
  }
  return values
}

// Heuristic onset times, independent of the simulated contact track.
// A 5 ms peak has to clear both the clip floor and recent background.
export function onsets(samples, sampleRate) {
  const hop = Math.max(1,Math.round(.005*sampleRate))
  const bins = Math.ceil(samples.length/hop)
  const peaks = new Float32Array(bins)
  let max=0
  for(let i=0;i<samples.length;i++){
    const j=Math.floor(i/hop)
    peaks[j]=Math.max(peaks[j],Math.abs(samples[i]))
    max=Math.max(max,peaks[j])
  }
  let recent=0
  const times=[]
  for(let j=0;j<bins;j++){
    const t=j*hop/sampleRate
    if(peaks[j]>Math.max(.10*max,3*recent) && t-(times.at(-1)??-1)>=.03) times.push(t)
    recent=.8*recent+.2*peaks[j]
  }
  return times
}
