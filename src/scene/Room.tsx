import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import * as THREE from 'three'
import { useGame, live } from '../store'
import type { YearData } from '../data'
import { MONTHS } from '../data'
import { dayOfYear } from '../sim'

// Placeholder room layout (blockout). Real-room photos replace materials later.
const WALL = '#b9b0d6', FLOOR = '#9a7458', DESK = '#d9a877'
const NOTE_COLORS = ['#ffd866', '#ff9e64', '#a9dc76', '#78dce8', '#ab9df2', '#ff6188', '#fce566', '#7bd88f']

type Pose = { pos: [number, number, number]; look: [number, number, number] }
const POSES: Record<string, Pose> = {
  intro: { pos: [0, 1.6, 2.6], look: [0, 1.3, -2.5] },
  // story shots: each aims a little low so the subject sits above the text panel
  desk: { pos: [0, 1.72, -0.2], look: [0, 1.2, -2.6] },
  monitor: { pos: [0, 1.32, -1.35], look: [0, 0.98, -2.5] },
  calendar: { pos: [0, 1.85, -1.55], look: [0, 1.62, -3] },
  notes: { pos: [-0.35, 1.5, -1.5], look: [-0.8, 1.2, -3] },
  chair: { pos: [0.35, 1.25, -0.5], look: [1.4, 0.35, -1.85] },
  clock: { pos: [0.95, 1.72, -1.75], look: [1.42, 1.52, -3] },
  shelf: { pos: [-1.15, 1.8, -1.55], look: [-1.62, 1.6, -2.85] },
  reveal: { pos: [0, 1.75, 2.2], look: [0, 1.25, -2.5] },
}

/** Re-render when a value on the mutable `live` object changes (checked once a frame). */
function useLive<T>(read: () => T): T {
  const [v, setV] = useState(read)
  const cur = useRef(v)
  useFrame(() => { const n = read(); if (n !== cur.current) { cur.current = n; setV(n) } })
  return v
}
/** 1 in daylight, 0 in the dead of night. */
const daylight = (h: number) => (h >= 8 && h <= 16 ? 1 : h > 16 && h < 21 ? 1 - (h - 16) / 5 : h >= 5 && h < 8 ? (h - 5) / 3 : 0)

/** Text drawn to a canvas texture on a plane: readable in the room and lit like the room. */
function Label({ text, width, position, color = '#e9e4ff', size = 48, weight = 600, align = 'center', glow = false }: {
  text: string; width: number; position: [number, number, number]; color?: string; size?: number; weight?: number; align?: 'center' | 'left'; glow?: boolean
}) {
  const tex = useMemo(() => {
    const c = document.createElement('canvas')
    const g = c.getContext('2d')!
    const font = `${weight} ${size}px ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`
    g.font = font
    const lines = text.split('\n')
    const w = Math.ceil(Math.max(...lines.map((l) => g.measureText(l).width))) + size
    c.width = w; c.height = Math.ceil(lines.length * size * 1.25 + size * 0.4)
    g.font = font; g.fillStyle = color; g.textBaseline = 'middle'; g.textAlign = align
    lines.forEach((l, i) => g.fillText(l, align === 'center' ? w / 2 : size / 2, size * 0.7 + i * size * 1.25))
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
    return { t, aspect: c.height / c.width }
  }, [text, color, size, weight, align])
  const h = width * tex.aspect
  const on = useGame((st) => st.lightsOn)
  return (
    <mesh position={[position[0] + (align === 'left' ? width / 2 : 0), position[1], position[2]]}>
      <planeGeometry args={[width, h]} />
      {glow ? <meshBasicMaterial map={tex.t} transparent toneMapped={false} /> : <meshStandardMaterial map={tex.t} transparent emissive="#ffffff" emissiveMap={tex.t} emissiveIntensity={on ? 0.35 : 0.01} />}
    </mesh>
  )
}

function useFov() {
  const { camera, size } = useThree()
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera
    const aspect = size.width / size.height
    // keep the desk's horizontal framing on portrait screens
    cam.fov = aspect >= 1 ? 50 : Math.min(85, (2 * Math.atan(Math.tan((50 * Math.PI) / 360) * (1.25 / aspect)) * 180) / Math.PI)
    cam.updateProjectionMatrix()
  }, [camera, size])
}

function CameraRig() {
  useFov()
  const { camera } = useThree()
  const phase = useGame((s) => s.phase)
  const look = useRef(new THREE.Vector3(...POSES.intro.look))
  const key = phase === 'loading' ? 'intro' : phase
  useFrame((state, dt) => {
    const p = (phase === 'play' ? POSES[live.pose] : POSES[key]) ?? POSES.intro
    const k = 1 - Math.exp(-dt * 2.2)
    // gentle breathing so the seated view never feels frozen
    const t = state.clock.elapsedTime
    camera.position.lerp(new THREE.Vector3(p.pos[0] + Math.sin(t * 0.4) * 0.01, p.pos[1] + Math.sin(t * 0.6) * 0.008, p.pos[2]), k)
    look.current.lerp(new THREE.Vector3(...p.look), k)
    camera.lookAt(look.current)
  })
  return null
}

function Lights() {
  const on = useGame((s) => s.lightsOn)
  const amb = useRef<THREE.AmbientLight>(null!)
  const lamp = useRef<THREE.PointLight>(null!)
  const ceil = useRef<THREE.PointLight>(null!)
  const alarm = useRef<THREE.PointLight>(null!)
  const phase = useGame((s) => s.phase)
  useFrame((st, dt) => {
    const k = 1 - Math.exp(-dt * 3)
    // while playing, the room follows the round's clock: bright by day, lamp-lit at night
    const day = phase === 'play' ? daylight(live.hour) : 0.8
    amb.current.intensity += ((on ? 0.45 + 0.75 * day : 0.04) - amb.current.intensity) * k
    lamp.current.intensity += ((on ? 3 + 6 * (1 - day) : 0) - lamp.current.intensity) * k
    ceil.current.intensity += ((on ? 9 + 12 * day : 0) - ceil.current.intensity) * k
    const red = phase === 'play' && live.crunch ? 5 + Math.sin(st.clock.elapsedTime * 6) * 2 : 0
    alarm.current.intensity += (red - alarm.current.intensity) * k
  })
  return (
    <>
      <ambientLight ref={amb} intensity={0.04} color="#b8b4ff" />
      <pointLight ref={ceil} position={[0, 2.9, 0]} intensity={0} distance={10} color="#ffe9cc" />
      <pointLight ref={lamp} position={[-0.75, 1.25, -2.2]} intensity={0} distance={3} color="#ffc277" />
      <pointLight ref={alarm} position={[0, 2.4, -2.2]} intensity={0} distance={6} color="#ff3050" />
    </>
  )
}

function Shell() {
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2}><planeGeometry args={[8, 6]} /><meshStandardMaterial color={FLOOR} /></mesh>
      <mesh position={[0, 3, 0]} rotation-x={Math.PI / 2}><planeGeometry args={[8, 6]} /><meshStandardMaterial color="#e6e0f2" /></mesh>
      <mesh position={[0, 1.5, -3]}><planeGeometry args={[8, 3]} /><meshStandardMaterial color={WALL} /></mesh>
      <mesh position={[4, 1.5, 0]} rotation-y={-Math.PI / 2}><planeGeometry args={[6, 3]} /><meshStandardMaterial color={WALL} /></mesh>
      <mesh position={[0, 1.5, 3]} rotation-y={Math.PI}><planeGeometry args={[8, 3]} /><meshStandardMaterial color={WALL} /></mesh>
      {/* left wall with a window hole: four panels */}
      <group position={[-4, 0, 0]} rotation-y={Math.PI / 2}>
        {/* the hole sits at local x = 1.25, which is world z = -1.25 where the window frame is */}
        <mesh position={[-1.31, 1.5, 0]}><planeGeometry args={[3.38, 3]} /><meshStandardMaterial color={WALL} /></mesh>
        <mesh position={[2.56, 1.5, 0]}><planeGeometry args={[0.88, 3]} /><meshStandardMaterial color={WALL} /></mesh>
        <mesh position={[1.25, 0.59, 0]}><planeGeometry args={[1.74, 1.18]} /><meshStandardMaterial color={WALL} /></mesh>
        <mesh position={[1.25, 2.67, 0]}><planeGeometry args={[1.74, 0.66]} /><meshStandardMaterial color={WALL} /></mesh>
      </group>
      {/* rug */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.005, -1.2]}><circleGeometry args={[1.4, 48]} /><meshStandardMaterial color="#7d6bb5" /></mesh>
    </group>
  )
}

function Desk({ data }: { data: YearData }) {
  const phase = useGame((s) => s.phase)
  const screen = useLive(() => live.screen)
  const coffee = useRef<THREE.Mesh>(null!)
  useFrame(() => {
    const h = 0.02 + 0.12 * live.mug
    coffee.current.scale.y = h / 0.14
    coffee.current.position.y = 0.775 + h / 2
  })
  return (
    <group>
      <RoundedBox args={[2.2, 0.05, 0.85]} radius={0.01} position={[0, 0.75, -2.35]} >
        <meshStandardMaterial color={DESK} />
      </RoundedBox>
      {[[-1, -2.0], [1, -2.0], [-1, -2.7], [1, -2.7]].map(([x, z], i) => (
        <mesh key={i} position={[x, 0.37, z]}><boxGeometry args={[0.05, 0.74, 0.05]} /><meshStandardMaterial color="#5a4433" /></mesh>
      ))}
      {/* monitor */}
      <mesh position={[0, 0.85, -2.5]}><boxGeometry args={[0.25, 0.02, 0.18]} /><meshStandardMaterial color="#222" /></mesh>
      <mesh position={[0, 0.98, -2.52]}><boxGeometry args={[0.05, 0.25, 0.04]} /><meshStandardMaterial color="#222" /></mesh>
      <RoundedBox args={[1.0, 0.6, 0.04]} radius={0.015} position={[0, 1.17, -2.5]}><meshStandardMaterial color="#111" /></RoundedBox>
      <mesh position={[0, 1.17, -2.477]}>
        <planeGeometry args={[0.94, 0.54]} />
        <meshStandardMaterial color="#0d1020" emissive={phase === 'intro' || phase === 'loading' ? '#000' : '#1a2350'} emissiveIntensity={1.2} />
      </mesh>
      {phase === 'play' && screen && <Label key={screen} text={screen} width={screen.includes('\n') ? 0.5 : 0.42} position={[0, 1.17, -2.47]} color="#a9b8ff" glow />}
      {phase !== 'play' && phase !== 'intro' && phase !== 'loading' && <Label text={`${data.year}\nthat's a wrap`} width={0.4} position={[0, 1.17, -2.47]} color="#a9b8ff" glow />}
      {/* keyboard + mouse */}
      <RoundedBox args={[0.5, 0.02, 0.16]} radius={0.006} position={[0, 0.785, -2.1]}><meshStandardMaterial color="#cfcfd8" /></RoundedBox>
      <mesh position={[0.4, 0.79, -2.1]} scale={[1, 0.5, 1.4]}><sphereGeometry args={[0.035, 16, 12]} /><meshStandardMaterial color="#cfcfd8" /></mesh>
      {/* mug = shift timer */}
      <group position={[0.75, 0, -2.15]}>
        <mesh position={[0, 0.85, 0]}><cylinderGeometry args={[0.055, 0.05, 0.15, 24, 1, true]} /><meshStandardMaterial color="#f2efe9" side={THREE.DoubleSide} /></mesh>
        <mesh position={[0, 0.777, 0]}><cylinderGeometry args={[0.05, 0.05, 0.005, 24]} /><meshStandardMaterial color="#f2efe9" /></mesh>
        <mesh ref={coffee} position={[0, 0.84, 0]}><cylinderGeometry args={[0.048, 0.046, 0.14, 24]} /><meshStandardMaterial color="#4a2c1a" /></mesh>
        <mesh position={[0.065, 0.85, 0]} rotation-y={Math.PI / 2}><torusGeometry args={[0.03, 0.008, 8, 16, Math.PI]} /><meshStandardMaterial color="#f2efe9" /></mesh>
      </group>
      {/* lamp */}
      <group position={[-0.8, 0.775, -2.45]}>
        <mesh><cylinderGeometry args={[0.08, 0.09, 0.02, 24]} /><meshStandardMaterial color="#333" /></mesh>
        <mesh position={[0.05, 0.22, 0.05]} rotation-z={-0.25}><cylinderGeometry args={[0.01, 0.01, 0.45]} /><meshStandardMaterial color="#333" /></mesh>
        <mesh position={[0.12, 0.45, 0.2]} rotation-x={0.9}><coneGeometry args={[0.08, 0.12, 24, 1, true]} /><meshStandardMaterial color="#e0b040" side={THREE.DoubleSide} /></mesh>
      </group>
    </group>
  )
}

/** Sticky-note face drawn to a canvas texture: crisp at any distance, no DOM overlay. */
function useNoteTexture(color: string, name: string, sub: string, badge: string | null, badgeColor: string) {
  return useMemo(() => {
    const c = document.createElement('canvas'); c.width = c.height = 256
    const g = c.getContext('2d')!
    g.fillStyle = color; g.fillRect(0, 0, 256, 256)
    g.fillStyle = 'rgba(0,0,0,0.08)'; g.fillRect(0, 0, 256, 34)
    g.fillStyle = '#1b1722'; g.textAlign = 'center'; g.textBaseline = 'middle'
    const words = name.split(' ')
    const lines = words.length > 1 && name.length > 10 ? [words.slice(0, -1).join(' '), words.at(-1)!] : [name]
    g.font = `700 ${lines.length > 1 ? 36 : 40}px "Comic Sans MS", "Chalkboard SE", "Segoe Print", ui-sans-serif, sans-serif`
    lines.forEach((l, i) => g.fillText(l, 128, 110 + (i - (lines.length - 1) / 2) * 40))
    g.font = '500 24px ui-sans-serif, system-ui, sans-serif'; g.globalAlpha = 0.7
    g.fillText(sub, 128, 170); g.globalAlpha = 1
    if (badge) { g.fillStyle = badgeColor; g.font = '800 26px ui-sans-serif, system-ui, sans-serif'; g.fillText(badge, 128, 212) }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4
    return tex
  }, [color, name, sub, badge, badgeColor])
}

function Note({ i, shift }: { i: number; shift: YearData['shifts'][number] }) {
  const tex = useNoteTexture(NOTE_COLORS[i], shift.name, shift.note ?? `${shift.commits} commits`, shift.yard ? `YARD #${shift.yard}` : null, '#7a2d00')
  const side = i < 4 ? -1 : 1
  const j = i % 4
  const x = side * (0.72 + (j % 2) * 0.26)
  const y = 1.6 - Math.floor(j / 2) * 0.27
  const tilt = ((i * 37) % 9 - 4) * 0.02
  const on = useGame((st) => st.lightsOn)
  const grow = useRef<THREE.Mesh>(null!)
  useFrame((_, dt) => { const sc = grow.current.scale.x; grow.current.scale.setScalar(sc + (1 - sc) * Math.min(1, dt * 8)) })
  return (
    <mesh ref={grow} position={[x, y, -2.97]} rotation-z={tilt} scale={0.01}>
      <planeGeometry args={[0.22, 0.22]} />
      <meshStandardMaterial map={tex} emissive="#ffffff" emissiveMap={tex} emissiveIntensity={on ? 0.12 : 0} />
    </mesh>
  )
}

/** A sticky note goes up the day its project gets its first commit. */
function StickyNotes({ data }: { data: YearData }) {
  const day = useLive(() => live.day)
  return <group>{data.shifts.map((s, i) => (s.first && dayOfYear(s.first) <= day ? <Note key={s.id} i={i} shift={s} /> : null))}</group>
}

/** The year as a wall calendar: 53 week columns x 7 day rows, coloured by real commit counts. */
function Heatmap({ data }: { data: YearData }) {
  const ref = useRef<THREE.InstancedMesh>(null!)
  const cells = useMemo(() => {
    const out: { col: number; row: number; n: number }[] = []
    const start = Date.UTC(data.year, 0, 1)
    const offset = new Date(start).getUTCDay()
    for (let d = 0; d < 365; d++) {
      const t = new Date(start + d * 86400000)
      const key = t.toISOString().slice(0, 10)
      out.push({ col: Math.floor((d + offset) / 7), row: (d + offset) % 7, n: data.days[key] || 0 })
    }
    return out
  }, [data])
  const day = useLive(() => live.day)
  useLayoutEffect(() => {
    const m = new THREE.Matrix4()
    const s = 0.026
    cells.forEach((cell, i) => {
      m.makeTranslation((cell.col - 26) * s, (3 - cell.row) * s, 0)
      ref.current.setMatrixAt(i, m)
    })
    ref.current.instanceMatrix.needsUpdate = true
  }, [cells])
  // squares light up as the year is lived: only days already reached show their commits
  useLayoutEffect(() => {
    const c = new THREE.Color(), hi = new THREE.Color('#ffe08a')
    cells.forEach((cell, i) => {
      const v = cell.n === 0 || i > day ? 0 : Math.min(1, Math.log1p(cell.n) / Math.log1p(120))
      if (v === 0) c.set(i > day ? '#57506a' : '#3a3645')
      else c.set('#a8521a').lerp(hi, v)
      ref.current.setColorAt(i, c)
    })
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true
  }, [cells, day])
  return (
    <group position={[0, 1.95, -2.975]}>
      <mesh position={[0, 0.03, -0.004]}><planeGeometry args={[1.56, 0.36]} /><meshStandardMaterial color="#16141c" /></mesh>
      <instancedMesh ref={ref} args={[undefined, undefined, cells.length]}>
        <planeGeometry args={[0.021, 0.021]} />
        <meshStandardMaterial emissiveIntensity={0.4} />
      </instancedMesh>
      <Label text={`${data.year} · every square is a day at the desk`} width={0.72} position={[-0.72, 0.16, 0.002]} align="left" />
      {MONTHS.map((m, i) => {
        const startDay = Math.round((Date.UTC(data.year, i, 1) - Date.UTC(data.year, 0, 1)) / 86400000)
        const col = Math.floor((startDay + new Date(Date.UTC(data.year, 0, 1)).getUTCDay()) / 7)
        return <Label key={m} text={m.slice(0, 3)} width={0.05} position={[(col - 26) * 0.026 + 0.02, -0.12, 0.002]} color="#9b97ad" />
      })}
    </group>
  )
}

function Clock() {
  const hand = useRef<THREE.Group>(null!), minute = useRef<THREE.Group>(null!)
  useFrame(() => {
    hand.current.rotation.z = -((live.hour % 12) / 12) * Math.PI * 2
    minute.current.rotation.z = -(live.hour % 1) * Math.PI * 2
  })
  return (
    <group position={[1.42, 1.78, -2.97]} scale={0.62}>
      <mesh><circleGeometry args={[0.28, 48]} /><meshStandardMaterial color="#f4f1ea" /></mesh>
      <mesh position={[0, 0, -0.005]}><circleGeometry args={[0.3, 48]} /><meshStandardMaterial color="#222" /></mesh>
      {Array.from({ length: 12 }, (_, i) => (
        <mesh key={i} position={[Math.sin((i / 12) * Math.PI * 2) * 0.24, Math.cos((i / 12) * Math.PI * 2) * 0.24, 0.002]}>
          <circleGeometry args={[0.012, 8]} /><meshStandardMaterial color="#333" />
        </mesh>
      ))}
      <group ref={hand} position={[0, 0, 0.004]}>
        <mesh position={[0, 0.07, 0]}><planeGeometry args={[0.03, 0.16]} /><meshStandardMaterial color="#d33" /></mesh>
      </group>
      <group ref={minute} position={[0, 0, 0.005]}>
        <mesh position={[0, 0.1, 0]}><planeGeometry args={[0.016, 0.22]} /><meshStandardMaterial color="#222" /></mesh>
      </group>
      <mesh position={[0, 0, 0.006]}><circleGeometry args={[0.02, 12]} /><meshStandardMaterial color="#111" /></mesh>
    </group>
  )
}

/** The window looks out on a skyline of the year: one building per month, height = commits. */
function WindowSkyline({ data }: { data: YearData }) {
  const max = Math.max(...data.months)
  const sky = useRef<THREE.MeshBasicMaterial>(null!)
  const dayC = useMemo(() => new THREE.Color('#8fd0ff'), []), nightC = useMemo(() => new THREE.Color('#1b1f4a'), [])
  useFrame(() => { sky.current.color.copy(nightC).lerp(dayC, daylight(live.hour)) })
  return (
    <group position={[-4.0, 0, -1.25]} rotation-y={Math.PI / 2}>
      {/* frame */}
      {[[0, 2.32, 1.74, 0.06], [0, 1.18, 1.74, 0.06], [-0.87, 1.75, 0.06, 1.2], [0.87, 1.75, 0.06, 1.2], [0, 1.75, 0.03, 1.14]].map(([x, y, w, hh], i) => (
        <mesh key={i} position={[x, y, 0.02]}><boxGeometry args={[w, hh, 0.04]} /><meshStandardMaterial color="#ddd" /></mesh>
      ))}
      {/* outside */}
      <mesh position={[0, 1.75, -1.2]}><planeGeometry args={[6, 3]} /><meshBasicMaterial ref={sky} color="#1b1f4a" /></mesh>
      <mesh position={[1.2, 2.6, -1.19]}><circleGeometry args={[0.12, 24]} /><meshBasicMaterial color="#fff6d5" /></mesh>
      {data.months.map((n, i) => {
        const hgt = 0.08 + (n / max) * 0.95
        const peak = i === data.totals.peakMonth
        return (
          <mesh key={i} position={[-1.0 + i * 0.18, 1.22 + hgt / 2, -1.0]}>
            <boxGeometry args={[0.15, hgt, 0.1]} />
            <meshBasicMaterial color={peak ? '#ffb454' : '#2e335f'} />
          </mesh>
        )
      })}
      <Label text={`one building per month · tallest: ${MONTHS[data.totals.peakMonth]}`} width={1.3} position={[0, 1.02, 0.05]} />
    </group>
  )
}

/** One box lands on the shelf for every dozen releases shipped. Blockspell's silver medal sits on the end. */
function Shelf() {
  const boxes = useLive(() => Math.min(21, Math.ceil(live.shipped / 12)))
  const medal = useLive(() => live.medal)
  const colors = ['#e06c75', '#61afef', '#c678dd', '#98c379', '#e5c07b', '#56b6c2']
  return (
    <group position={[-1.62, 1.78, -2.85]} scale={0.8}>
      <mesh><boxGeometry args={[1.0, 0.03, 0.25]} /><meshStandardMaterial color="#8a6648" /></mesh>
      {Array.from({ length: boxes }, (_, i) => (
        <mesh key={i} position={[-0.42 + (i % 7) * 0.12, 0.065 + Math.floor(i / 7) * 0.1, (i % 2) * 0.03]} rotation-y={((i * 31) % 7 - 3) * 0.05}>
          <boxGeometry args={[0.1, 0.1, 0.1]} /><meshStandardMaterial color={colors[i % colors.length]} />
        </mesh>
      ))}
      {medal && (
        <mesh position={[0.44, 0.08, 0.05]} rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.055, 0.055, 0.015, 24]} /><meshStandardMaterial color="#d8dde6" metalness={0.8} roughness={0.25} emissive="#8892a6" emissiveIntensity={0.4} />
        </mesh>
      )}
    </group>
  )
}

/** The second chair. Empty until the first AI-signed commit of the year, then the robot sits in it. */
function SecondChair() {
  const here = useLive(() => live.robot)
  const bot = useRef<THREE.Group>(null!)
  useFrame((st) => { if (bot.current) bot.current.position.y = 0.7 + Math.sin(st.clock.elapsedTime * 1.4) * 0.02 })
  return (
    <group position={[1.45, 0, -1.85]} rotation-y={-0.5}>
      <mesh position={[0, 0.45, 0]}><boxGeometry args={[0.45, 0.05, 0.45]} /><meshStandardMaterial color="#5d5680" /></mesh>
      <mesh position={[0, 0.75, -0.2]}><boxGeometry args={[0.45, 0.55, 0.05]} /><meshStandardMaterial color="#5d5680" /></mesh>
      {[[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]].map(([x, z], i) => (
        <mesh key={i} position={[x, 0.22, z]}><cylinderGeometry args={[0.015, 0.015, 0.44]} /><meshStandardMaterial color="#222" /></mesh>
      ))}
      {here && (
        <group ref={bot} position={[0, 0.7, 0]}>
          <RoundedBox args={[0.3, 0.24, 0.24]} radius={0.05}><meshStandardMaterial color="#e8825c" /></RoundedBox>
          <mesh position={[-0.07, 0.02, 0.125]}><sphereGeometry args={[0.04, 16, 12]} /><meshStandardMaterial color="#fff" emissive="#fff" emissiveIntensity={0.6} /></mesh>
          <mesh position={[0.07, 0.02, 0.125]}><sphereGeometry args={[0.04, 16, 12]} /><meshStandardMaterial color="#fff" emissive="#fff" emissiveIntensity={0.6} /></mesh>
          <mesh position={[0, 0.17, 0]}><cylinderGeometry args={[0.008, 0.008, 0.1]} /><meshStandardMaterial color="#3a2418" /></mesh>
          <mesh position={[0, 0.23, 0]}><sphereGeometry args={[0.025, 12, 10]} /><meshStandardMaterial color="#fff27a" emissive="#fff27a" emissiveIntensity={1.5} /></mesh>
          <pointLight position={[0, 0.1, 0.3]} color="#ffb089" intensity={0.6} distance={1.4} />
        </group>
      )}
    </group>
  )
}

export function Room() {
  const data = useGame((s) => s.data)
  return (
    <>
      <color attach="background" args={['#0b0a10']} />
      <CameraRig />
      <Lights />
      <Shell />
      {data && (
        <>
          <Desk data={data} />
          <StickyNotes data={data} />
          <Heatmap data={data} />
          <Clock />
          <WindowSkyline data={data} />
          <Shelf />
          <SecondChair />
        </>
      )}
    </>
  )
}
