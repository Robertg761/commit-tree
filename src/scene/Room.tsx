import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import * as THREE from 'three'
import { useGame, mug } from '../store'
import type { YearData } from '../data'
import { MONTHS, fmtHour } from '../data'

// Placeholder room layout (blockout). Real-room photos replace materials later.
const WALL = '#2a2733', FLOOR = '#3b2f2a', DESK = '#8a6a4f'
const NOTE_COLORS = ['#ffd866', '#ff9e64', '#a9dc76', '#78dce8', '#ab9df2', '#ff6188', '#fce566', '#7bd88f']

type Pose = { pos: [number, number, number]; look: [number, number, number] }
const POSES: Record<string, Pose> = {
  intro: { pos: [0, 1.6, 2.6], look: [0, 1.3, -2.5] },
  rhythm0: { pos: [0, 2.05, -0.9], look: [0, 2.2, -3] },
  rhythm1: { pos: [1.3, 1.85, -1.2], look: [2.1, 2.0, -3] },
  rhythm2: { pos: [-1.6, 1.7, -0.6], look: [-4, 1.75, -1.25] },
  rhythm3: { pos: [0.3, 1.5, -0.2], look: [1.45, 0.75, -1.85] },
  desk: { pos: [0, 1.45, -0.35], look: [0, 1.3, -2.8] },
  shift: { pos: [0, 1.2, -1.55], look: [0, 1.17, -2.45] },
  reveal: { pos: [0, 1.75, 2.2], look: [0, 1.25, -2.5] },
}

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
  const step = useGame((s) => s.rhythmStep)
  const look = useRef(new THREE.Vector3(...POSES.intro.look))
  const key = phase === 'rhythm' ? `rhythm${step}` : phase === 'loading' ? 'intro' : phase
  useFrame((state, dt) => {
    const p = POSES[key] ?? POSES.intro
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
  useFrame((_, dt) => {
    const k = 1 - Math.exp(-dt * 3)
    amb.current.intensity += ((on ? 0.35 : 0.04) - amb.current.intensity) * k
    lamp.current.intensity += ((on ? 6 : 0) - lamp.current.intensity) * k
    ceil.current.intensity += ((on ? 14 : 0) - ceil.current.intensity) * k
  })
  return (
    <>
      <ambientLight ref={amb} intensity={0.04} color="#b8b4ff" />
      <pointLight ref={ceil} position={[0, 2.9, 0]} intensity={0} distance={10} color="#ffe9cc" />
      <pointLight ref={lamp} position={[-0.75, 1.25, -2.2]} intensity={0} distance={3} color="#ffc277" />
    </>
  )
}

function Shell() {
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2}><planeGeometry args={[8, 6]} /><meshStandardMaterial color={FLOOR} /></mesh>
      <mesh position={[0, 3, 0]} rotation-x={Math.PI / 2}><planeGeometry args={[8, 6]} /><meshStandardMaterial color="#1d1b24" /></mesh>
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
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.005, -1.2]}><circleGeometry args={[1.4, 48]} /><meshStandardMaterial color="#4b3f6b" /></mesh>
    </group>
  )
}

function Desk({ data }: { data: YearData }) {
  const phase = useGame((s) => s.phase)
  const coffee = useRef<THREE.Mesh>(null!)
  useFrame(() => {
    const h = 0.02 + 0.12 * mug.level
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
      {phase === 'desk' && <Label text={`pick a sticky note\n8 shifts from ${data.year}`} width={0.5} position={[0, 1.17, -2.47]} color="#8fa3ff" glow />}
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

function Note({ i, shift, clickable }: { i: number; shift: YearData['shifts'][number]; clickable: boolean }) {
  const done = useGame((s) => s.results[shift.id])
  const start = useGame((s) => s.startShift)
  const [hover, setHover] = useState(false)
  useEffect(() => { document.body.style.cursor = hover && clickable ? 'pointer' : 'default' }, [hover, clickable])
  const badge = done ? (done.lockMissed ? 'LOCK MISSED' : `★ ${Math.round(done.score)}`) : null
  const tex = useNoteTexture(NOTE_COLORS[i], shift.name, `${shift.commits} commits`, badge, done?.lockMissed ? '#b0003a' : '#1b5e20')
  const side = i < 4 ? -1 : 1
  const j = i % 4
  const x = side * (0.72 + (j % 2) * 0.26)
  const y = 1.6 - Math.floor(j / 2) * 0.27
  const tilt = ((i * 37) % 9 - 4) * 0.02
  const lit = hover && clickable
  const on = useGame((st) => st.lightsOn)
  return (
    <mesh
      position={[x, y, -2.97 + (lit ? 0.01 : 0)]} rotation-z={tilt} scale={lit ? 1.1 : 1}
      onPointerOver={(e) => { e.stopPropagation(); setHover(true) }}
      onPointerOut={() => setHover(false)}
      onClick={(e) => { e.stopPropagation(); if (clickable) start(shift.id) }}
    >
      <planeGeometry args={[0.22, 0.22]} />
      <meshStandardMaterial map={tex} emissive="#ffffff" emissiveMap={tex} emissiveIntensity={!on ? 0 : lit ? 0.45 : 0.12} />
    </mesh>
  )
}

function StickyNotes({ data }: { data: YearData }) {
  const phase = useGame((s) => s.phase)
  return <group>{data.shifts.map((s, i) => <Note key={s.id} i={i} shift={s} clickable={phase === 'desk'} />)}</group>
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
  useLayoutEffect(() => {
    const m = new THREE.Matrix4(), c = new THREE.Color()
    const s = 0.026
    cells.forEach((cell, i) => {
      m.makeTranslation((cell.col - 26) * s, (3 - cell.row) * s, 0)
      ref.current.setMatrixAt(i, m)
      const v = cell.n === 0 ? 0 : Math.min(1, Math.log1p(cell.n) / Math.log1p(120))
      if (v === 0) c.set('#3a3645')
      else c.set('#1f4d2b').lerp(new THREE.Color('#7bffa0'), v)
      ref.current.setColorAt(i, c)
    })
    ref.current.instanceMatrix.needsUpdate = true
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true
  }, [cells])
  return (
    <group position={[0, 2.25, -2.975]}>
      <mesh position={[0, 0.03, -0.004]}><planeGeometry args={[1.56, 0.36]} /><meshStandardMaterial color="#16141c" /></mesh>
      <instancedMesh ref={ref} args={[undefined, undefined, cells.length]}>
        <planeGeometry args={[0.021, 0.021]} />
        <meshStandardMaterial emissiveIntensity={0.4} />
      </instancedMesh>
      <Label text={`${data.year} · ${data.totals.activeDays} days at the desk`} width={0.62} position={[-0.72, 0.16, 0.002]} align="left" />
      {MONTHS.map((m, i) => {
        const startDay = Math.round((Date.UTC(data.year, i, 1) - Date.UTC(data.year, 0, 1)) / 86400000)
        const col = Math.floor((startDay + new Date(Date.UTC(data.year, 0, 1)).getUTCDay()) / 7)
        return <Label key={m} text={m.slice(0, 3)} width={0.05} position={[(col - 26) * 0.026 + 0.02, -0.12, 0.002]} color="#9b97ad" />
      })}
    </group>
  )
}

function Clock({ data }: { data: YearData }) {
  const h = data.totals.peakHour
  const hourAngle = -((h % 12) / 12) * Math.PI * 2
  return (
    <group position={[2.1, 2.0, -2.97]}>
      <mesh><circleGeometry args={[0.28, 48]} /><meshStandardMaterial color="#f4f1ea" /></mesh>
      <mesh position={[0, 0, -0.005]}><circleGeometry args={[0.3, 48]} /><meshStandardMaterial color="#222" /></mesh>
      {Array.from({ length: 12 }, (_, i) => (
        <mesh key={i} position={[Math.sin((i / 12) * Math.PI * 2) * 0.24, Math.cos((i / 12) * Math.PI * 2) * 0.24, 0.002]}>
          <circleGeometry args={[0.012, 8]} /><meshStandardMaterial color="#333" />
        </mesh>
      ))}
      <group rotation-z={hourAngle} position={[0, 0, 0.004]}>
        <mesh position={[0, 0.08, 0]}><planeGeometry args={[0.03, 0.18]} /><meshStandardMaterial color="#d33" /></mesh>
      </group>
      <mesh position={[0, 0, 0.006]}><circleGeometry args={[0.02, 12]} /><meshStandardMaterial color="#111" /></mesh>
      <Label text={`desk hour: ${fmtHour(h)}`} width={0.4} position={[0, -0.4, 0.01]} />
    </group>
  )
}

/** The window looks out on a skyline of the year: one building per month, height = commits. */
function WindowSkyline({ data }: { data: YearData }) {
  const max = Math.max(...data.months)
  return (
    <group position={[-4.0, 0, -1.25]} rotation-y={Math.PI / 2}>
      {/* frame */}
      {[[0, 2.32, 1.74, 0.06], [0, 1.18, 1.74, 0.06], [-0.87, 1.75, 0.06, 1.2], [0.87, 1.75, 0.06, 1.2], [0, 1.75, 0.03, 1.14]].map(([x, y, w, hh], i) => (
        <mesh key={i} position={[x, y, 0.02]}><boxGeometry args={[w, hh, 0.04]} /><meshStandardMaterial color="#ddd" /></mesh>
      ))}
      {/* outside */}
      <mesh position={[0, 1.75, -1.2]}><planeGeometry args={[6, 3]} /><meshBasicMaterial color="#1b1f4a" /></mesh>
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

function Shelf({ data }: { data: YearData }) {
  const max = Math.max(1, ...data.shelf.map((s) => s.commits))
  return (
    <group position={[-2.1, 1.45, -2.85]}>
      <mesh><boxGeometry args={[1.0, 0.03, 0.25]} /><meshStandardMaterial color="#6d5240" /></mesh>
      {data.shelf.map((s, i) => {
        const h = 0.1 + (s.commits / max) * 0.2
        return (
          <group key={s.repo} position={[-0.3 + i * 0.3, h / 2 + 0.015, 0]}>
            <mesh><boxGeometry args={[0.16, h, 0.16]} /><meshStandardMaterial color={['#e06c75', '#61afef', '#c678dd'][i % 3]} /></mesh>
            <Label text={`${s.repo}\n${s.commits}`} width={0.14} position={[0, h / 2 + 0.06, 0.09]} />
          </group>
        )
      })}
    </group>
  )
}

/** The second chair: the AI share of the year, as a glowing orb sized by agent commits. */
function SecondChair({ data }: { data: YearData }) {
  const orb = useRef<THREE.Mesh>(null!)
  const share = data.totals.aiCommits / Math.max(1, data.totals.commits)
  useFrame((st) => { orb.current.position.y = 0.72 + Math.sin(st.clock.elapsedTime * 1.4) * 0.025 })
  return (
    <group position={[1.45, 0, -1.85]} rotation-y={-0.5}>
      <mesh position={[0, 0.45, 0]}><boxGeometry args={[0.45, 0.05, 0.45]} /><meshStandardMaterial color="#3d3950" /></mesh>
      <mesh position={[0, 0.75, -0.2]}><boxGeometry args={[0.45, 0.55, 0.05]} /><meshStandardMaterial color="#3d3950" /></mesh>
      {[[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]].map(([x, z], i) => (
        <mesh key={i} position={[x, 0.22, z]}><cylinderGeometry args={[0.015, 0.015, 0.44]} /><meshStandardMaterial color="#222" /></mesh>
      ))}
      <mesh ref={orb} position={[0, 0.72, 0]}>
        <sphereGeometry args={[0.06 + share * 0.3, 32, 24]} />
        <meshStandardMaterial color="#d97757" emissive="#d97757" emissiveIntensity={1.4} />
      </mesh>
      <pointLight position={[0, 0.75, 0.1]} color="#d97757" intensity={0.8} distance={1.4} />
      <Label text={`the second chair\n${data.totals.aiCommits.toLocaleString('en-US')} agent commits`} width={0.42} position={[0, 1.12, -0.17]} />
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
          <Clock data={data} />
          <WindowSkyline data={data} />
          <Shelf data={data} />
          <SecondChair data={data} />
        </>
      )}
    </>
  )
}
