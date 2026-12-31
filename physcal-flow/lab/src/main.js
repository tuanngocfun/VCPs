import './style.css'
import {mountPen} from './pen.js'
import {createIcons, createElement, CircleHelp,Download,Shuffle,Video,Focus,Route,Gauge,Info,Play,Pause,RotateCcw,SkipForward,Box,X,BoxSelect} from 'lucide'
import {simulate, FPS, HZ, DURATION, SIZE, RADIUS, HEIGHT} from './physics.js'
import {createScene} from './scene.js'
import {summarize, envelope, onsets} from './analysis.js'

const $ = id => document.getElementById(id)
const LENGTH = DURATION+1, COUNT = 128
const video = $('movie')
const solidCanvas = $('solid'), xrayCanvas = $('xray')
let solid, xray, data, params, faces = [], worker, time=1.85, playing=false, request, last
let videoURL, audio, attacks=[], offset=0, revision=0
createIcons({icons:{CircleHelp,Download,Shuffle,Video,Focus,Route,Gauge,Info,Play,RotateCcw,SkipForward,Box,X}})
$('position').max = LENGTH
$('end').textContent = LENGTH.toFixed(2)
$('about').onclick = $('explain').onclick = () => $('method').showModal()
$('close').onclick = () => $('method').close()
$('export').ariaLabel = 'Export run'
$('about').ariaLabel = 'How it works'

let disposePen
function showPen(on) {
  if(on === $('diceLab').hidden) return
  toggle(false)
  $('diceLab').hidden = $('actions').hidden = on
  $('penLab').hidden = !on
  $('diceTab').ariaPressed = String(!on)
  $('penTab').ariaPressed = String(on)
  document.title = (on ? 'Pen visibility' : 'Dice shake simulator') + ' · PhysCal'
  if(on) {
    try { disposePen = mountPen($('penLab')) }
    catch { $('penLab').textContent = 'Enable WebGL 2 and reload to view the pen rig.' }
  } else {
    disposePen?.()
    disposePen = undefined
    draw(time)
    trace()
  }
}
$('diceTab').onclick = () => showPen(false)
$('penTab').onclick = () => showPen(true)

function alertUser(message='') {
  $('alert').textContent = message
  $('alert').hidden = !message
}
function pips(n) {
  const positions = [[5],[1,9],[1,5,9],[1,3,7,9],[1,3,5,7,9],[1,3,4,6,7,9]][n-1]
  const face = document.createElement('div')
  face.className='pips'
  face.ariaLabel = 'Face '+n
  for (const i of positions) {
    const el=document.createElement('i')
    el.style.gridArea = Math.ceil(i/3)+' / '+((i-1)%3+1)
    face.append(el)
  }
  return face
}
const bars = Array.from({length:6},(_,i)=>{
  const row=document.createElement('div')
  row.className='row'
  row.innerHTML='<div class="rail"><i></i></div><output></output>'
  row.prepend(pips(i+1))
  $('bars').append(row)
  return row
})
function distribution() {
  const {counts,fractions,unsettled} = summarize(faces)
  const max = Math.max(...fractions)
  bars.forEach((row,i)=>{
    row.classList.toggle('leader',max>0 && fractions[i]===max)
    row.querySelector('.rail i').style.width = (100*fractions[i])+'%'
    row.querySelector('output').value = faces.length ? (100*fractions[i]).toFixed(1)+'%' : '—'
    row.title='Face '+(i+1)+' · '+counts[i]+' of '+faces.length
  })
  $('unfinished').textContent=unsettled ? unsettled+' unsettled' : ''
  $('progress').textContent = faces.length+' / '+COUNT+' trials'
  $('batchStatus').textContent = faces.length===COUNT ? 'Complete' : 'Running…'
  $('export').disabled = faces.length!==COUNT
}
function trace() {
  if(!data || $('diceLab').hidden) return
  const canvas=$('signal')
  const w=canvas.clientWidth,h=canvas.clientHeight
  const d=Math.min(2,devicePixelRatio)
  canvas.width=w*d; canvas.height=h*d
  const c=canvas.getContext('2d')
  c.scale(d,d)
  const bottom=h-22, mid=audio ? bottom/3 : bottom/2
  c.font='11px Plex, monospace'
  for(let i=0;i<=LENGTH;i++){
    const x=i*w/LENGTH
    c.fillStyle='#2a3544'
    c.fillRect(Math.min(x,w-1),0,1,bottom)
    c.fillStyle='#96a3b6'
    c.textAlign=i===0?'left':i===LENGTH?'right':'center'
    c.fillText(i+'s',x,h-3)
  }
  c.fillStyle='#2a3544'; c.fillRect(0,mid,w,1)
  const waveform=audio ? envelope(audio.getChannelData(0),audio.sampleRate,offset,LENGTH,Math.max(1,w)) : null
  $('waveLabel').textContent = waveform ? 'Clip audio' : 'Die speed'
  const vals=waveform || data.frames.map(f=>f.speed)
  const peak=Math.max(.001,...vals)
  c.fillStyle='#64dccd'
  $('peaks').hidden=!audio
  canvas.closest('.trace').classList.toggle('with-audio',!!audio)
  if(waveform){
    const marks=attacks.filter(t=>t>=offset && t<offset+LENGTH)
    $('onsets').textContent=marks.length
    c.fillStyle='#bf9afb'
    for(const t of marks) c.fillRect((t-offset)*w/LENGTH,mid+5,2,mid-10)
    c.fillStyle='#64dccd'
    vals.forEach((v,i)=>{ const size=v*(mid-4)/peak; c.fillRect(i,mid/2-size/2,1,Math.max(size,.7)) })
  }else{
    c.beginPath(); c.moveTo(0,mid-4)
    vals.forEach((v,i)=>c.lineTo(i*w/(FPS*LENGTH),mid-4-v*(mid-7)/peak))
    c.lineTo(w*DURATION/LENGTH,mid-4)
    c.strokeStyle='#6fe7dc'; c.lineWidth=1.5;c.stroke()
    c.globalAlpha=.24;c.fill();c.globalAlpha=1
  }
  c.fillStyle='#ff904e'
  for(const hit of data.hits){
    const size=6+(mid-13)*Math.min(1,hit.strength)
    c.fillRect(hit.t*w/LENGTH,bottom-size-3,2,size)
  }
  $('hitcount').textContent = data.hits.length
}
new ResizeObserver(trace).observe($('signal'))
function draw(t){
  if(!data) return
  time=Math.min(LENGTH,Math.max(0,t))
  $('time').textContent=time.toFixed(2)
  $('position').value=time
  $('cursor').style.left=(100*time/LENGTH)+'%'
  const i=Math.min(data.frames.length-1,Math.round(time*FPS))
  const f=data.frames[i]
  const lift=Math.min(1,Math.max(0,(time-DURATION)*1.65))
  const frame={...f,cup:[f.cup[0],.19*lift*lift*(3-2*lift),f.cup[2]]}
  if(!videoURL) solid?.draw(frame,[])
  else if(video.readyState>=1) {
    const target=Math.min(video.duration,offset+time)
    if(!playing || Math.abs(video.currentTime-target)>.12) video.currentTime=target
  }
  const trail=$('trail').ariaPressed==='true' ? data.frames.slice(Math.max(0,i-34),i+1).map(v=>v.p) : []
  xray?.draw(frame,trail)
  $('speed').textContent=f.speed.toFixed(2)+' m/s'
  const shown=lift>=.65
  const label=shown ? (data.face?'Face '+data.face:'Unsettled') : 'Under cup'
  if($('face').dataset.value!==label) {
    $('outcome').textContent=label
    $('face').dataset.value=label
    $('face').replaceChildren(shown && data.face?pips(data.face):createElement(BoxSelect))
  }
}
function tick(now){
  if(!playing) return
  draw(time+(now-last)*Number($('rate').value)/1000)
  last=now
  if(time>=LENGTH) toggle(false)
  else request=requestAnimationFrame(tick)
}
function toggle(on){
  cancelAnimationFrame(request)
  if(on && time>=LENGTH) draw(0)
  playing=on
  $('play').replaceChildren(createElement(on?Pause:Play))
  $('play').ariaLabel=on?'Pause':'Play'
  if(on){
    if(videoURL && video.readyState>=1) {
      video.currentTime=Math.min(time+offset,video.duration)
      video.playbackRate=Number($('rate').value)
      if(!video.ended) video.play().catch(()=>{})
    }
    last=performance.now()
    request=requestAnimationFrame(tick)
  } else video.pause()
}
$('play').onclick=()=>toggle(!playing)
$('rate').onchange=()=>{video.playbackRate=Number($('rate').value)}
$('replay').onclick=()=>{ draw(0);toggle(true) }
$('position').oninput=e=>{toggle(false);draw(+e.target.value)}
$('reveal').onclick=()=>{toggle(false);draw(LENGTH)}
$('trail').onclick=e=>{
  e.currentTarget.ariaPressed=String(e.currentTarget.ariaPressed!=='true')
  draw(time)
}
document.querySelectorAll('.reset').forEach((b,i)=>b.onclick=()=>[solid,xray][i]?.reset())
function run(auto){
  if(!$('seed').reportValidity()) return
  toggle(false)
  worker?.terminate()
  params={seed:Number($('seed').value),preset:$('preset').value}
  data=simulate(params)
  faces=[]
  distribution()
  draw(auto?0:time)
  trace()
  worker=new Worker(new URL('./batch.js',import.meta.url),{type:'module'})
  const current=worker
  worker.onmessage=e=>{if(current===worker){faces=e.data;distribution()}}
  worker.onerror=()=>{if(current===worker) $('batchStatus').textContent='Failed'}
  worker.postMessage({...params,count:COUNT})
  if(auto) toggle(true)
}
$('run').onclick=()=>{
  const previous=Number($('seed').value)
  let next
  do { next=1+Math.floor(Math.random()*999999) } while(next===previous)
  $('seed').value=next
  run(true)
}
$('preset').onchange=()=>run(true)
$('seed').onchange=()=>{if(Number($('seed').value)!==params?.seed) run(true)}
$('seed').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();run(true)}}
$('export').onclick=()=>{
  const record={schema:1,simulation:'PhysCal cup',solver:'cannon-es 0.20.0',...params,driveHz:HZ,framesPerSecond:FPS,
    dieEdgeM:SIZE,cupRadiusM:RADIUS,cupHeightM:HEIGHT,durationSeconds:DURATION,
    reference:data,trialFaces:faces,...summarize(faces)}
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([JSON.stringify(record)],{type:'application/json'}))
  a.download='physcal-'+params.preset+'-'+params.seed+'.json';a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
function clearVideo(){
  toggle(false);revision++
  video.onloadedmetadata=video.onerror=null
  video.removeAttribute('src');video.load()
  if(videoURL) URL.revokeObjectURL(videoURL)
  videoURL=audio=null;offset=0
  video.hidden=$('clipTools').hidden=true
  solidCanvas.hidden=$('fileBtn').hidden=document.querySelector('.reset').hidden=false
  $('leftTitle').textContent='Cup view';$('leftTag').textContent='SIMULATED'
  $('file').value='';alertUser();draw(time);trace()
}
$('remove').onclick=clearVideo
$('offset').onchange=e=>{
  offset=Math.min(Math.max(0,Number(e.target.value)),video.duration)
  e.target.value=offset;toggle(false);draw(time);trace()
}
$('fileBtn').onclick=()=>$('file').click()
$('file').onchange=async e=>{
  const file=e.target.files[0]
  if(!file) return
  clearVideo()
  const rev=revision
  videoURL=URL.createObjectURL(file)
  video.onerror=()=>{clearVideo();alertUser('Cannot play this video. Choose a browser-compatible local clip.')}
  video.onloadedmetadata=async()=>{
    if(!Number.isFinite(video.duration)) {clearVideo();alertUser('Choose a video with a finite duration.');return}
    video.hidden=$('clipTools').hidden=false
    solidCanvas.hidden=$('fileBtn').hidden=document.querySelector('.reset').hidden=true
    $('leftTitle').textContent='Local video';$('leftTag').textContent='MANUAL SYNC'
    $('offset').max=video.duration;$('offset').value=0
    draw(0)
    try {
      if(file.size>64*1024*1024 || video.duration>90) throw Error()
      const decoder=new OfflineAudioContext(1,1,24000)
      const decoded=await decoder.decodeAudioData(await file.arrayBuffer())
      if(rev===revision) {audio=decoded;attacks=onsets(decoded.getChannelData(0),decoded.sampleRate);trace()}

    } catch {
      if(rev===revision) alertUser('No audio waveform available for this clip. Showing simulated speed and impacts.')
    }
  }
  video.src=videoURL
}
try{
  solid=createScene(solidCanvas,'solid')
  xray=createScene(xrayCanvas,'xray')
  $('play').disabled=false
  run(false)
} catch(error) {
  alertUser('3D initialization failed. Enable WebGL 2 and reload the page.')
  console.error(error)
}
