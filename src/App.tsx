import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import './App.css'
import * as THREE from 'three'

type Message = {
  name: string
  text: string
}

type Axis = 'x' | 'y'

type Players = Record<Axis, string | null>

type BallState = {
  position: { x: number; y: number; z: number }
  rotation: { x: number; y: number; z: number }
  won: boolean
}

type Wall = { x: number; y: number; width: number; height: number }

const edgeWalls: Wall[] = [
  { x: 0, y: -1.44, width: 4, height: 0.12 },
  { x: 0, y: 1.44, width: 4, height: 0.12 },
  { x: -1.94, y: 0, width: 0.12, height: 3 },
  { x: 1.94, y: 0, width: 0.12, height: 3 },
]
const levels: Wall[][] = [
  [
    { x: -0.9, y: -0.425, width: 0.12, height: 2.15 },
    { x: 0, y: 0.475, width: 0.12, height: 2.05 },
    { x: 0.9, y: -0.425, width: 0.12, height: 2.15 },
  ],
  [
    { x: -1.35, y: 0.45, width: 0.12, height: 2.1 },
    { x: -0.45, y: -0.45, width: 0.12, height: 2.1 },
    { x: 0.45, y: 0.45, width: 0.12, height: 2.1 },
    { x: 1.28, y: -0.45, width: 0.12, height: 2.1 },
  ],
  [
    { x: -1.15, y: -0.48, width: 0.12, height: 2.04 },
    { x: -0.25, y: 0.48, width: 0.12, height: 2.04 },
    { x: 0.65, y: -0.48, width: 0.12, height: 2.04 },
    { x: 1.35, y: 0.3, width: 0.12, height: 2.4 },
    { x: -0.7, y: 0.15, width: 0.85, height: 0.12 },
    { x: 0.2, y: -0.2, width: 0.85, height: 0.12 },
  ],
  [
    { x: -1.35, y: -0.5, width: 0.12, height: 2 },
    { x: -0.65, y: 0.5, width: 0.12, height: 2 },
    { x: 0.05, y: -0.5, width: 0.12, height: 2 },
    { x: 0.75, y: 0.5, width: 0.12, height: 2 },
    { x: 1.35, y: -0.45, width: 0.12, height: 2.1 },
    { x: -1, y: -0.05, width: 0.6, height: 0.12 },
    { x: 0.4, y: 0.05, width: 0.6, height: 0.12 },
  ],
  [
    { x: -1.45, y: 0.45, width: 0.12, height: 2.1 },
    { x: -0.8, y: -0.45, width: 0.12, height: 2.1 },
    { x: -0.15, y: 0.45, width: 0.12, height: 2.1 },
    { x: 0.5, y: -0.45, width: 0.12, height: 2.1 },
    { x: 0.95, y: 0.45, width: 0.12, height: 2.1 },
    { x: -1.1, y: 0.05, width: 0.55, height: 0.12 },
    { x: 0.25, y: -0.05, width: 0.55, height: 0.12 },
  ],
]
const goal = { x: 1.42, y: 0.98, radius: 0.42 }
const ballRadius = 0.2

function App() {
  const [name, setName] = useState('')
  const [text, setText] = useState('')
  const [messages, setMessages] = useState<Message[]>([])
  const [connected, setConnected] = useState(false)
  const [players, setPlayers] = useState<Players>({ x: null, y: null })
  const [myAxis, setMyAxis] = useState<Axis | null>(null)
  const [joinError, setJoinError] = useState('')
  const [level, setLevel] = useState(1)
  const socketRef = useRef<WebSocket | null>(null)
  const sceneContainerRef = useRef<HTMLDivElement | null>(null)
  const plateRef = useRef<THREE.Group | null>(null)
  const ballRef = useRef<THREE.Mesh | null>(null)
  const rotationRef = useRef({ x: 0, y: 0 })
  const ballStateRef = useRef<BallState>({
    position: { x: -1.55, y: -1.05, z: 0.2 },
    rotation: { x: 0, y: 0, z: 0 },
    won: false,
  })
  const [won, setWon] = useState(false)

  useEffect(() => {
    const socket = new WebSocket(
      'wss://connectionlost.buffon.uber.space/ws'
    )

    socketRef.current = socket

    socket.onopen = () => setConnected(true)
    socket.onclose = () => setConnected(false)

    socket.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data)

        if (
          message?.type === 'plate-state' &&
          Number.isFinite(message.rotation?.x) &&
          Number.isFinite(message.rotation?.y) &&
          Number.isFinite(message.ball?.position?.x) &&
          Number.isFinite(message.ball?.position?.y) &&
          Number.isFinite(message.ball?.position?.z) &&
          Number.isFinite(message.ball?.rotation?.x) &&
          Number.isFinite(message.ball?.rotation?.y) &&
          Number.isFinite(message.ball?.rotation?.z) &&
          typeof message.ball?.won === 'boolean' &&
          Number.isInteger(message.level) &&
          message.level >= 1 &&
          message.level <= levels.length
        ) {
          rotationRef.current = message.rotation
          ballStateRef.current = message.ball
          setLevel(message.level)
          setWon(message.ball.won)
          plateRef.current?.rotation.set(message.rotation.x, message.rotation.y, 0)
          ballRef.current?.position.set(
            message.ball.position.x,
            message.ball.position.y,
            message.ball.position.z,
          )
          ballRef.current?.rotation.set(
            message.ball.rotation.x,
            message.ball.rotation.y,
            message.ball.rotation.z,
          )
          return
        }

        if (
          message?.type === 'plate-players' &&
          (message.players?.x === null || typeof message.players?.x === 'string') &&
          (message.players?.y === null || typeof message.players?.y === 'string') &&
          (message.yourAxis === null ||
            message.yourAxis === 'x' ||
            message.yourAxis === 'y')
        ) {
          setPlayers(message.players)
          setMyAxis(message.yourAxis)
          return
        }

        if (message?.type === 'plate-join-error' && typeof message.text === 'string') {
          setJoinError(message.text)
          return
        }

        if (
          typeof message?.name === 'string' &&
          typeof message?.text === 'string'
        ) {
          setMessages((previous) =>
            [...previous, message].slice(-100)
          )
        }
      } catch {
        console.error('Ungültige Chatnachricht')
      }
    }

    return () => {
      socket.onopen = null
      socket.onclose = null
      socket.onmessage = null
      socket.close()
    }
  }, [])

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (
      !name.trim() ||
      !text.trim() ||
      socketRef.current?.readyState !== WebSocket.OPEN
    ) return

    socketRef.current.send(JSON.stringify({
      name: name.trim(),
      text: text.trim(),
    }))

    setText('')
  }

  useEffect(() => {
    const container = sceneContainerRef.current
    if (!container) return

    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#101827')

    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100)
    camera.position.set(0, 0, 8)

    const renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setSize(container.clientWidth, container.clientHeight)
    renderer.shadowMap.enabled = true
    container.appendChild(renderer.domElement)

    const plate = new THREE.Group()
    scene.add(plate)
    plateRef.current = plate
    plate.rotation.set(rotationRef.current.x, rotationRef.current.y, 0)

    const levelWalls = levels[level - 1]
    const plateShape = new THREE.Shape()
    plateShape.moveTo(-2, -1.5)
    plateShape.lineTo(2, -1.5)
    plateShape.lineTo(2, 1.5)
    plateShape.lineTo(-2, 1.5)
    plateShape.closePath()
    const holePath = new THREE.Path()
    holePath.absellipse(
      goal.x,
      goal.y,
      goal.radius,
      goal.radius,
      0,
      Math.PI * 2,
      true,
    )
    plateShape.holes.push(holePath)
    const plateGeometry = new THREE.ExtrudeGeometry(plateShape, {
      depth: 0.14,
      bevelEnabled: false,
    })
    plateGeometry.translate(0, 0, -0.14)
    const plateMaterial = new THREE.MeshStandardMaterial({
      color: '#69b7ff',
      roughness: 0.8,
      metalness: 0.05,
    })
    const surface = new THREE.Mesh(plateGeometry, plateMaterial)
    surface.receiveShadow = true
    plate.add(surface)

    const ballGeometry = new THREE.SphereGeometry(ballRadius, 32, 24)
    const ballMaterial = new THREE.MeshStandardMaterial({
      color: '#ff9f43',
      roughness: 0.35,
      metalness: 0.05,
    })
    const ball = new THREE.Mesh(ballGeometry, ballMaterial)
    ball.castShadow = true
    ball.position.set(
      ballStateRef.current.position.x,
      ballStateRef.current.position.y,
      ballStateRef.current.position.z,
    )
    ball.rotation.set(
      ballStateRef.current.rotation.x,
      ballStateRef.current.rotation.y,
      ballStateRef.current.rotation.z,
    )
    scene.add(ball)
    ballRef.current = ball

    const wallMaterial = new THREE.MeshStandardMaterial({
      color: '#f4d28b',
      roughness: 0.8,
    })
    const wallGeometries: THREE.BoxGeometry[] = []
    for (const wall of [...edgeWalls, ...levelWalls]) {
      const geometry = new THREE.BoxGeometry(wall.width, wall.height, 0.22)
      const mesh = new THREE.Mesh(geometry, wallMaterial)
      mesh.position.set(wall.x, wall.y, 0.11)
      mesh.castShadow = true
      mesh.receiveShadow = true
      plate.add(mesh)
      wallGeometries.push(geometry)
    }

    const goalGeometry = new THREE.CircleGeometry(goal.radius, 48)
    const goalMaterial = new THREE.MeshBasicMaterial({ color: '#101827' })
    const goalHole = new THREE.Mesh(goalGeometry, goalMaterial)
    goalHole.position.set(goal.x, goal.y, -0.145)
    plate.add(goalHole)

    const goalRingGeometry = new THREE.RingGeometry(
      goal.radius,
      goal.radius + 0.055,
      48,
    )
    const goalRingMaterial = new THREE.MeshStandardMaterial({
      color: '#f0d166',
      side: THREE.DoubleSide,
    })
    const goalRing = new THREE.Mesh(goalRingGeometry, goalRingMaterial)
    goalRing.position.set(goal.x, goal.y, 0.012)
    plate.add(goalRing)

    scene.add(new THREE.AmbientLight(0xffffff, 1.5))

    const light = new THREE.DirectionalLight(0xffffff, 3)
    light.position.set(-2, 4, 7)
    light.castShadow = true
    scene.add(light)

    const resizeObserver = new ResizeObserver(() => {
      const { clientWidth: width, clientHeight: height } = container
      if (!width || !height) return

      camera.aspect = width / height
      camera.updateProjectionMatrix()
      camera.position.z = Math.max(
        3.8,
        4.2 / (2 * Math.tan(Math.PI / 8) * (width / height)),
      )
      renderer.setSize(width, height)
    })
    resizeObserver.observe(container)

    let animationId = 0

    function animate() {
      animationId = requestAnimationFrame(animate)
      renderer.render(scene, camera)
    }

    animate()

    return () => {
      cancelAnimationFrame(animationId)
      plateRef.current = null
      ballRef.current = null
      resizeObserver.disconnect()
      plateGeometry.dispose()
      plateMaterial.dispose()
      ballGeometry.dispose()
      ballMaterial.dispose()
      wallGeometries.forEach((geometry) => geometry.dispose())
      wallMaterial.dispose()
      goalGeometry.dispose()
      goalMaterial.dispose()
      goalRingGeometry.dispose()
      goalRingMaterial.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [level])

  function joinAxis(axis: Axis) {
    if (
      !name.trim() ||
      socketRef.current?.readyState !== WebSocket.OPEN ||
      myAxis
    ) return

    setJoinError('')
    socketRef.current.send(JSON.stringify({
      type: 'plate-join',
      axis,
      name: name.trim(),
    }))
  }

  function tiltPlate(axis: Axis, direction: number) {
    if (
      myAxis !== axis ||
      socketRef.current?.readyState !== WebSocket.OPEN
    ) return

    socketRef.current.send(JSON.stringify({ type: 'plate-tilt', axis, direction }))
  }

  return (
    <main className="chat">
      <h1>Connectionlost Chat</h1>
      <p role="status">
        {connected ? 'Verbunden' : 'Nicht verbunden – Seite neu laden'}
      </p>

      <label>
        Dein Name
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={30}
          placeholder="Dein Name"
        />
      </label>

      <section className="messages" role="log" aria-label="Chat">
        {messages.length === 0 && <p>Noch keine Nachrichten.</p>}

        {messages.map((message, index) => (
          <article key={index}>
            <strong>{message.name}</strong>
            <p>{message.text}</p>
          </article>
        ))}
      </section>

      <form onSubmit={send}>
        <input
          aria-label="Nachricht"
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={2000}
          placeholder="Deine Nachricht …"
        />
        <button disabled={!connected || !name.trim() || !text.trim()}>
          Senden
        </button>
      </form>

      <h2>Labyrinth – Level {level} von {levels.length}</h2>
      <div
        ref={sceneContainerRef}
        className="three-scene"
        role="img"
        aria-label={`Physikalisches Kugellabyrinth, Level ${level} von ${levels.length}, mit Zielloch`}
      />
      <p className="scene-hint">
        Steuert die Kugel gemeinsam vom Start unten links durch das Labyrinth bis zum Zielloch.
      </p>
      <p className={won ? 'game-status game-won' : 'game-status'} role="status" aria-live="polite">
        {won
          ? level === levels.length
            ? 'Gewonnen! Alle fünf Level geschafft.'
            : `Level ${level} geschafft! Das nächste Level startet gleich.`
          : `Ziel: Kugel ins Loch rollen – Level ${level} von ${levels.length}.`}
      </p>
      <section className="plate-players" aria-label="Steuerplätze für die Platte">
        <div className="plate-player">
          <div>
            <strong>X-Achse</strong>
            <span>{players.x ?? 'Noch frei'}</span>
          </div>
          {myAxis === 'x' ? (
            <div className="plate-controls" role="group" aria-label="X-Achse bewegen">
              <button type="button" disabled={!connected} onClick={() => tiltPlate('x', -1)}>
                X −5°
              </button>
              <button type="button" disabled={!connected} onClick={() => tiltPlate('x', 1)}>
                X +5°
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={!connected || !name.trim() || Boolean(myAxis) || Boolean(players.x)}
              onClick={() => joinAxis('x')}
            >
              {players.x ? 'X-Platz belegt' : 'X-Steuerung beitreten'}
            </button>
          )}
        </div>
        <div className="plate-player">
          <div>
            <strong>Y-Achse</strong>
            <span>{players.y ?? 'Noch frei'}</span>
          </div>
          {myAxis === 'y' ? (
            <div className="plate-controls" role="group" aria-label="Y-Achse bewegen">
              <button type="button" disabled={!connected} onClick={() => tiltPlate('y', -1)}>
                Y −5°
              </button>
              <button type="button" disabled={!connected} onClick={() => tiltPlate('y', 1)}>
                Y +5°
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={!connected || !name.trim() || Boolean(myAxis) || Boolean(players.y)}
              onClick={() => joinAxis('y')}
            >
              {players.y ? 'Y-Platz belegt' : 'Y-Steuerung beitreten'}
            </button>
          )}
        </div>
      </section>
      {myAxis && <p role="status">Du steuerst die {myAxis.toUpperCase()}-Achse.</p>}
      {joinError && <p className="join-error" role="alert">{joinError}</p>}
    </main>
  )
}

export default App