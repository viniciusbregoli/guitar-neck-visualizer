import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { centerX, fretX, frets, scale, stringY } from './music.ts'

function finish(color: string, metalness = 0, roughness = 0.42) {
  return new T.MeshStandardMaterial({ color, metalness, roughness })
}

function grain(base: string, dark: string, light: string) {
  const canvas = document.createElement('canvas')
  canvas.width = 2048
  canvas.height = 512
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = base
  ctx.fillRect(0, 0, 2048, 512)
  let seed = 19
  function rand() {
    seed = seed * 16807 % 2147483647
    return seed / 2147483647
  }
  for (let i = 0; i < 6400; i++) {
    const x = rand() * 2450 - 450, y = rand() * 512
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.quadraticCurveTo(x + 90, y + Math.sin(y / 42) * 5, x + rand() * 480, y + rand() * 3)
    ctx.lineWidth = rand() ** 5 * 5 + 0.4
    ctx.strokeStyle = rand() > 0.48 ? dark : light
    ctx.globalAlpha = rand() * 0.32
    ctx.stroke()
  }
  const mat = finish('white')
  mat.map = new T.CanvasTexture(canvas)
  mat.map.colorSpace = T.SRGBColorSpace
  mat.map.wrapS = mat.map.wrapT = T.RepeatWrapping
  mat.map.repeat.set(1 / 23, 1 / 8)
  mat.map.anisotropy = 8
  return mat
}

export function studio() {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 512
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#17181b'
  ctx.fillRect(0, 0, 1024, 512)
  for (const [x,y,w,h,color] of [
    [0,40,1024,100,'#cbcacc'], [12,166,318,40,'white'], [400,155,175,110,'white'],
    [600,201,114,8,'#cbcaca'], [842,123,108,165,'white'], [330,310,472,34,'#c5c4c1'],
    [10,280,160,165,'#989ca3'], [980,240,35,141,'white'], [500,400,473,50,'white'],
  ] as const) {
    ctx.fillStyle = color
    ctx.fillRect(x,y,w,h)
  }
  const map = new T.CanvasTexture(canvas)
  map.mapping = T.EquirectangularReflectionMapping
  map.colorSpace = T.SRGBColorSpace
  return map
}

function outline(x: number, y: number, curves: number[][]) {
  const shape = new T.Shape()
  shape.moveTo(x, y)
  for (const [a,b,c,d,e,f] of curves) {
    if (c === undefined) shape.lineTo(a,b)
    else shape.bezierCurveTo(a,b,c,d,e,f)
  }
  shape.closePath()
  return shape
}

const body = outline(44, 3, [
  [48,3.6,47.3,8.3,42.6,8.6], [39,8.8,35.9,7.8,35.9,10.3],
  [36,13.2,41.2,14.2,44.5,13.9], [50,13.6,53.3,10.3,56.7,10.5],
  [61.2,10.7,65.1,15.7,70.2,15.5], [77.5,15.3,80.8,9.9,80.8,0.5],
  [80.8,-10.2,76.7,-15.6,69.4,-15.6], [63.9,-15.6,60.3,-10.6,55,-10.5],
  [51.6,-10.4,48.6,-12.4,45,-11.9], [40,-11.2,39.8,-7.4,42.5,-7.4],
  [44.4,-7.4,48.2,-8.8,48.7,-5.6], [49,-3.9,47.9,-2.9,46.7,-2.9], [44,-2.9],
])

const guard = outline(45, 3, [
  [48.7,3.5,48.6,9.7,42.7,9.8], [39.9,9.8,38,9.5,37.8,10.4],
  [38,11.7,42.8,13.2,47.2,12], [51,11.1,53,9.4,56.8,9.2],
  [60.3,9.2,62.7,10.9,65.1,12.2], [66.5,13.1,67.4,12.6,67,11.1],
  [65.4,5.8,64,6,63.9,3.4], [63.9,-3.45], [66.9,-3.45],
  [67.9,-3.45,68.3,-4,68.1,-5.1], [67.2,-8.6,70,-9.9,71.7,-12.5],
  [72.8,-14.6,68.9,-15,65.6,-13.4], [61.3,-11.2,58.2,-9.1,55,-9.1],
  [51,-9,48.2,-11.6,44,-10.2], [42.4,-9.7,42.1,-8.4,43.7,-8.6],
  [51.3,-10,51.1,-3,47.5,-2.94], [45,-2.94],
])

const head = outline(0,2.04,[
  [-1.6,2.06,-1.6,3.45,-3.5,3.16], [-14.8,0.1],
  [-18.5,-0.9,-17.2,-6.4,-13.9,-5.5], [-12.6,-5.2,-12.4,-3.3,-10.3,-3.65],
  [-8.9,-3.86,-8.4,-4.15,-6.6,-4.1], [-3.6,-4.1,-3.6,-2.02,0,-2.02],
])

export function makeGuitar() {
  const group = new T.Group()
  const black = finish('#07080a', 0.12, 0.24)
  const dark = finish('#171719')
  const chrome = finish('#e1e3e6', 0.96, 0.19)
  const steel = finish('#b0afb0', 0.75, 0.32)
  chrome.envMapIntensity = 2.5
  steel.envMapIntensity = 1.65
  const white = finish('#fffef9', 0.04, 0.4)
  const pearl = finish('#fffaf0', 0.08, 0.24)
  const maple = grain('#e1a25c','#8a4826','#ffde93')
  const rosewood = grain('#48291f','#130b09','#a77757')
  const buckets = new Map<T.Material, T.BufferGeometry[]>()

  function add(geo: T.BufferGeometry, mat: T.Material) {
    if (!buckets.has(mat)) buckets.set(mat, [])
    buckets.get(mat)!.push(geo.index ? geo.toNonIndexed() : geo)
  }
  function carve(path: T.Shape, z: number, depth: number, bevel: number, mat: T.Material) {
    const geo = new T.ExtrudeGeometry(path, {
      depth: depth - 2 * bevel, bevelEnabled: bevel > 0, bevelSize: bevel,
      bevelThickness: bevel, bevelSegments: 8, curveSegments: 22,
    })
    add(geo.translate(0,0,z + bevel), mat)
  }
  function box(x: number,y: number,z: number,w: number,h: number,d: number,mat: T.Material,r = 0,angle = 0) {
    const geo = r ? new RoundedBoxGeometry(w,h,d,2,r) : new T.BoxGeometry(w,h,d)
    add(geo.rotateZ(angle).translate(x,y,z), mat)
  }
  function disc(x: number,y: number,z: number,r: number,d: number,mat: T.Material,top = r) {
    const geo = new T.CylinderGeometry(top,r,d,32)
    add(geo.rotateX(Math.PI/2).translate(x,y,z), mat)
  }
  function rod(from: number[], to: number[], radius: number, mat: T.Material) {
    const a = new T.Vector3(...from), b = new T.Vector3(...to)
    const geo = new T.CylinderGeometry(radius,radius,a.distanceTo(b),12)
    geo.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0), b.clone().sub(a).normalize()))
    const mid = a.lerp(b,0.5)
    add(geo.translate(mid.x,mid.y,mid.z), mat)
  }
  function screw(x: number,y: number,z: number) {
    disc(x,y,z,0.23,0.09,chrome,0.18)
    for (const angle of [0.36,1.93]) box(x,y,z+0.05,0.26,0.045,0.02,dark,0,angle)
  }

  carve(body,-4.5,4.5,0.54,black)
  // The forearm contour slopes toward the rear edge of the upper bout.
  const shell = buckets.get(black)![0]
  const vertices = shell.getAttribute('position')
  const normals = shell.getAttribute("normal")
  for (let i=0; i<vertices.count; i++) {
    const slope = Math.max(0, vertices.getX(i)*0.6 + vertices.getY(i)*0.8 - 50)
    if (vertices.getZ(i) > -1) {
      vertices.setZ(i, vertices.getZ(i) - slope*slope*0.018)
      normals.setXYZ(i, normals.getX(i)+slope*0.022, normals.getY(i)+slope*0.029, normals.getZ(i))
    }
  }
  carve(guard,0,0.15,0.045,dark)
  carve(guard,0.13,0.13,0.055,white)
  for (const [x,y] of [[39.1,10.6],[49.7,10.5],[58.3,8.5],[66.1,11.7],[63.4,4.4],
    [67.3,-4.3],[70.6,-13.3],[61.8,-10.4],[53.6,-8.6],[44.1,-9.5],[50.2,-3.4]]) screw(x,y,0.29)
  for (const [x,y] of [[35.6,10.7],[81.5,0]]) {
    rod([x-0.58,y,-2.1],[x+0.5,y,-2.1],0.39,chrome)
    rod([x-0.47,y,-2.1],[x-0.25,y,-2.1],0.61,chrome)
  }

  const end = fretX(frets) + 0.38
  const neck = outline(0,2.03,[[end,2.76],[end,-2.76],[0,-2.03]])
  carve(neck,-1.65,2.23,0.23,maple)
  carve(neck,0.53,0.43,0.085,rosewood)
  carve(head,-1.72,1.68,0.19,maple)
  const logo = document.createElement('canvas')
  logo.width = 512
  logo.height = 164
  const ctx = logo.getContext('2d')!
  ctx.fillStyle = '#392111'
  ctx.textAlign = 'center'
  ctx.font = 'italic bold 119px Georgia, serif'
  ctx.fillText('Fretline',256,124)
  const decal = new T.Mesh(new T.PlaneGeometry(5.7,1.83), new T.MeshBasicMaterial({
    map:new T.CanvasTexture(logo),transparent:true,depthWrite:false
  }))
  decal.rotation.z = 0.21
  decal.position.set(-6.59,-2.08,0)
  group.add(decal)
  box(0,0,0.94,0.37,4.28,0.61,white,0.07)
  for (let i = 1; i <= frets; i++) {
    const x = fretX(i), half = 2.09 + x * 0.015
    rod([x,-half,0.96],[x,half,0.96],0.102,chrome)
    if ([3,5,7,9,12,15,17,19,21].includes(i)) {
      for (const y of i === 12 ? [-1.13,1.13] : [0]) disc(centerX(i),y,0.96,0.33,0.025,pearl)
    }
  }

  // Stagger the bridge pickup and its pole pieces together.
  for (const [x, angle] of [[49.7,0],[55.1,0],[61,-0.25]]) {
    box(x,0,0.37,1.94,7.09,0.3,steel,0.15,angle)
    box(x,0,0.54,1.83,6.96,0.54,pearl,0.23,angle)
    for (let i=0; i<6; i++) {
      const y = stringY(i,x)
      disc(x - Math.tan(angle)*y,y,0.82,0.25,0.09,steel)
    }
    for (const y of [-3.93,3.93]) screw(x - Math.tan(angle)*y,y,0.34)
  }

  box(66.05,0,0.19,4.07,7.18,0.37,chrome,0.11)
  box(66.15,0,0.39,3.3,6.42,0.09,dark)
  box(67.99,0,0.61,0.23,7.04,0.68,chrome,0.06)
  for (let i=0; i<6; i++) {
    const y = stringY(i,scale), x = -2.54 - 2.41*i, postY = stringY(i,0) + 0.29
    disc(x,postY,0.02,0.72,0.14,chrome)
    disc(x,postY,0.19,0.5,0.24,steel,0.39)
    disc(x,postY,0.5,0.31,0.63,chrome)
    rod([x,postY,-1.84],[x-0.54,postY+2.08,-1.84],0.25,chrome)
    box(x-0.62,postY+2.37,-1.85,1.64,0.96,0.95,chrome,0.37,0.26)
    const saddle = 65.2 + 0.15 * (2-i%3)
    screw(64.3,y,0.39)
    box(saddle,y,0.71,1.62,0.95,0.64,chrome,0.11)
    box(saddle+0.23,y,1.04,0.57,0.28,0.06,dark,0.02)
    rod([saddle,y,0.67],[68.16,y,0.67],0.13,steel)
    for (const dy of [-0.29,0.29]) disc(saddle-0.42,y+dy,1.05,0.11,0.1,dark)
    const radius = 0.058 - i * 0.007
    rod([x,postY-0.29,0.55],[0,stringY(i,0),1.29],radius,steel)
    rod([0,stringY(i,0),1.29],[scale,y,1.19],radius,i < 3 ? steel : chrome)
  }
  box(-9.8,-1.58,0.53,0.33,1.32,0.22,chrome,0.07)
  screw(-9.8,-1.58,0.68)

  for (const [x,y] of [[64.8,-5.5],[66.2,-8.58],[68.8,-11.43]]) {
    disc(x,y,0.32,1.38,0.1,steel)
    disc(x,y,0.5,1.34,0.29,white,1.22)
    disc(x,y,1.03,0.87,0.8,pearl,0.77)
    for (let j=0; j<20; j++) {
      const a = j*Math.PI/10
      box(x+Math.cos(a)*1.06,y+Math.sin(a)*1.06,0.65,0.13,0.047,0.03,dark,0,a)
    }
  }
  box(60.2,-7,0.29,3.3,0.17,0.09,dark,0.03,-0.72)
  for (const s of [-1,1]) screw(60.2+s*1.73,-7-s*1.52,0.31)
  rod([60,-6.8,0.29],[59.1,-6.4,1.6],0.12,steel)
  box(59.1,-6.4,1.64,1.27,0.56,0.64,white,0.23,-0.72)

  for (const [r,z,mat] of [[1,0.05,chrome],[0.74,0.16,steel],[0.57,0.22,dark]] as const) {
    const geo = new T.SphereGeometry(1,40,18)
    add(geo.scale(4.45*r,1.71*r,0.19).rotateZ(0.48).translate(73.2,-6.77,z),mat)
  }
  disc(74.6,-6.05,0.44,0.71,0.15,chrome)
  disc(74.6,-6.05,0.53,0.43,0.06,dark)
  for (const s of [-1,1]) screw(73.2+3.37*s,-6.77+1.75*s,0.19)

  for (const [mat,geos] of buckets) {
    const mesh = new T.Mesh(mergeGeometries(geos), mat)
    mesh.castShadow = true
    mesh.receiveShadow = true
    group.add(mesh)
  }
  return group
}
