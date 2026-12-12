import * as T from 'three'
import { makeGuitar, studio } from './guitar.ts'
import { centerX, fretX, frets, spacing, stringY, type Position } from './music.ts'
import type { KeyPosition } from './key.ts'

export function createView(host: HTMLElement, onPick: (position: Position) => void) {
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true })
  renderer.setPixelRatio(Math.min(2.5, Math.max(1.5, devicePixelRatio)))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  host.prepend(renderer.domElement)
  const scene = new T.Scene()
  scene.environment = studio()
  scene.environmentIntensity = 0.61
  const camera = new T.OrthographicCamera(-55,55,25,-25,1,300)
  camera.position.z = 135
  const guitar = makeGuitar()
  const pivot = new T.Group()
  pivot.add(guitar)
  const key = new T.DirectionalLight(0xfffbf6, 2.45)
  key.position.set(-67,85,77)
  key.castShadow = true
  key.shadow.mapSize.set(2048,2048)
  Object.assign(key.shadow.camera, { left:-59, right:59, top:50, bottom:-50, far:220 })
  key.shadow.normalBias = 0.035
  key.shadow.radius = 5
  const fill = new T.DirectionalLight(0xe8efff,1.06)
  fill.position.set(45,-35,25)
  scene.add(pivot,key,fill)

  let neck = false, zoom = 1, tilt = 0, turn = 0
  let width = 0, height = 0, unit = 1
  const marker = host.querySelector<HTMLElement>('#marker')!
  const highlight = host.querySelector<HTMLElement>('#active-string')!
  const label = host.querySelector<HTMLElement>('#label')!
  let active: Position | undefined
  let sustained: Position[] = []
  const dots = Array.from({length:5}, () => {
    const dot = document.createElement('span')
    dot.className = 'sustained'
    host.append(dot)
    return dot
  })
  const ticks = [3,5,7,9,12,15,17,19,21].map(fret => {
    const tick = document.createElement('span')
    tick.className = 'tick'
    tick.textContent = String(fret)
    host.append(tick)
    return {fret,tick}
  })
  function project(x: number,y: number,z: number) {
    const point = new T.Vector3(x,y,z).applyMatrix4(guitar.matrixWorld).project(camera)
    return {x:(1+point.x)*width/2, y:(1-point.y)*height/2}
  }
  const keyMap = host.querySelector<HTMLElement>('#key-map')!
  let keyDots: { dot: HTMLElement, x: number, y: number }[] = []
  function setKey(positions: KeyPosition[]) {
    keyDots = positions.map(({index,fret,name,root}) => {
      const dot = document.createElement('span')
      dot.className = root ? 'root' : ''
      dot.textContent = name
      const x = centerX(fret)
      return {dot,x,y:stringY(index,x)}
    })
    keyMap.replaceChildren(...keyDots.map(({dot}) => dot))
    drawKey()
  }
  function drawKey() {
    if (!keyDots.length) return
    // Leave room between strings and between the two closest frets when tilted.
    const gap = spacing(0) * Math.cos(pivot.rotation.x)
    const step = (centerX(frets)-centerX(frets-1)) * Math.cos(pivot.rotation.y)
    const size = Math.min(26, unit * Math.min(gap,step) * 0.9)
    keyMap.style.setProperty('--dot', size+'px')
    keyMap.classList.toggle('compact',size < 14)
    for (const {dot,x,y} of keyDots) {
      const point = project(x,y,1.28)
      dot.style.left = point.x+'px'
      dot.style.top = point.y+'px'
    }
  }
  function overlay() {
    marker.hidden = !active
    highlight.hidden = !active
    host.style.setProperty('--dot', Math.max(4, Math.min(16, 0.64*unit))+'px')
    marker.classList.toggle('grouped', sustained.length>0)
    dots.forEach((dot,i) => {
      const p = sustained[i]
      dot.hidden = !p
      if (!p) return
      const x = centerX(p.fret)
      const point = project(x,stringY(p.index,x),1.28)
      dot.style.left = point.x + 'px'
      dot.style.top = point.y + 'px'
    })
    if (!active) return
    const end = fretX(frets)
    const start = project(0,stringY(active.index,0),1.29)
    const finish = project(end,stringY(active.index,end),1.22)
    const dx = finish.x-start.x, dy = finish.y-start.y
    highlight.style.left = start.x+'px'
    highlight.style.top = start.y+'px'
    highlight.style.width = Math.hypot(dx,dy)+'px'
    highlight.style.transform = 'rotate('+Math.atan2(dy,dx)+'rad)'
    const x = centerX(active.fret)
    const point = project(x,stringY(active.index,x),1.28)
    marker.style.left = point.x + 'px'
    marker.style.top = point.y + 'px'
    const top = project(x,3,1).y
    marker.style.setProperty('--stem', Math.max(24, Math.min(point.y-53, point.y-top+42))+'px')
    label.textContent = marker.dataset.note || ''
  }
  function draw() {
    if (width !== host.clientWidth || height !== host.clientHeight) {
      width = host.clientWidth
      height = host.clientHeight
      if (!width || !height) return
      renderer.setSize(width,height)
    }
    const compact = width < 680
    const angle = neck ? 0 : compact ? -0.37 : -0.115
    unit = Math.min(width / (neck ? 54 : 109), height / (neck ? 16 : compact ? 70 : 45)) * zoom
    camera.left = -width/(2*unit)
    camera.right = -camera.left
    camera.top = height/(2*unit)
    camera.bottom = -camera.top
    camera.updateProjectionMatrix()
    pivot.rotation.set(tilt + (neck ? 0 : -0.23),turn + (neck ? 0 : -0.12),angle,'ZYX')
    const center = neck ? 23 : 32
    const target = active ? centerX(active.fret) : 23
    const follow = Math.max(0, 1 - 1 / zoom ** 2)
    pivot.position.y = (neck ? 0 : compact ? 6 : 2.6) / Math.max(1,zoom)
    guitar.position.x = -center - (target-center)*follow
    guitar.position.y = active ? -stringY(active.index,target)*follow : 0
    renderer.render(scene,camera)
    for (const {fret,tick} of ticks) {
      const p = project(centerX(fret),-3.05,1)
      tick.hidden = (!neck && (fret > 12 || compact)) || (unit < 16 && fret > 15)
      tick.style.left = p.x+'px'
      tick.style.top = p.y + (neck ? 14 : 10) +'px'
    }
    drawKey()
    overlay()
  }
  function reset(fretboard = neck) {
    neck = fretboard
    zoom = 1
    tilt = turn = 0
    draw()
  }
  function magnify(delta: number) {
    zoom = T.MathUtils.clamp(zoom * 1.2 ** delta,0.7,4)
    draw()
  }
  function rotate(dx: number,dy: number) {
    tilt = T.MathUtils.clamp(tilt+dy, -0.89,1.1)
    turn = T.MathUtils.clamp(turn+dx, -1.1,1.1)
    draw()
  }
  function pick(event: PointerEvent) {
    const rect = host.getBoundingClientRect()
    const ray = new T.Raycaster()
    ray.setFromCamera(new T.Vector2((event.clientX-rect.left)*2/width-1,1-(event.clientY-rect.top)*2/height),camera)
    const local = ray.ray.applyMatrix4(guitar.matrixWorld.clone().invert())
    const p = local.intersectPlane(new T.Plane(new T.Vector3(0,0,1),-1.28),new T.Vector3())
    if (!p || p.x < -1.5 || p.x > fretX(frets) || Math.abs(p.y) > 2.85) return
    let fret = 0
    while (fret < frets && p.x > fretX(fret)) fret++
    const index = T.MathUtils.clamp(Math.round(2.5 - p.y/spacing(p.x)),0,5)
    onPick({index,fret})
  }
  let start: {x:number,y:number,moved:boolean} | undefined
  host.onpointerdown = e => {
    host.setPointerCapture(e.pointerId)
    start = { x:e.clientX, y:e.clientY, moved:false }
  }
  host.onpointermove = e => {
    if (!start) return
    const dx = e.clientX-start.x, dy = e.clientY-start.y
    if (!start.moved && Math.hypot(dx,dy)<4) return
    start = {x:e.clientX,y:e.clientY,moved:true}
    rotate(dx*0.005,dy*0.005)
  }
  host.onpointerup = e => {
    if (start && !start.moved) pick(e)
    start = undefined
  }
  host.onpointercancel = () => { start = undefined }
  host.addEventListener('wheel', e => {
    if (e.ctrlKey || e.metaKey) return
    e.preventDefault()
    magnify(T.MathUtils.clamp(-e.deltaY/110,-1,1))
  },{passive:false})
  new ResizeObserver(draw).observe(host)
  draw()
  return {
    rotate, reset, magnify, setKey,
    mark(position?: Position, note = '', others: Position[] = []) {
      if (position === active && marker.dataset.note === note && !sustained.length && !others.length) return
      sustained = others
      active = position
      marker.dataset.note = note
      if (zoom > 1 && active) draw()
      else overlay()
    }
  }
}
