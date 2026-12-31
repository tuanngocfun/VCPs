import { simulate } from './physics.js'

self.onmessage = ({data: {seed, preset, count}}) => {
  const faces = []
  for (let trial=1; trial<=count; trial++) {
    faces.push(simulate({seed,preset,trial}).face)
    if (trial % 4 === 0 || trial === count) self.postMessage(faces)
  }
  self.close()
}
