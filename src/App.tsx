import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import './App.css'
import * as THREE from 'three'

type Message = {
  name: string
  text: string
}

type Axis = 'x' | 'y'

type Players = Record<Axis, string | null>

type DeviceOrientationPermission = typeof DeviceOrientationEvent & {
  requestPermission?: () => Promise<string>
}

type BallState = {
  position: { x: number; y: number; z: number }
  rotation: { x: number; y: number; z: number }
  won: boolean
}

type Wall = { x: number; y: number; width: number; height: number; angle?: number }

const edgeWalls: Wall[] = [
  { x: 0, y: -1.44, width: 4, height: 0.12 },
  { x: 0, y: 1.44, width: 4, height: 0.12 },
  { x: -1.94, y: 0, width: 0.12, height: 3 },
  { x: 1.94, y: 0, width: 0.12, height: 3 },
]
const levelNames = [
  'Süßigkeiten-Slalom',
  'Zickzack-Zirkus',
  'Schräglagen-Alarm',
  'Insel-Hopping',
  'Flipper-Finale',
]
const levels: Wall[][] = [
  [
    { x: -0.55, y: -0.42, width: 2, height: 0.12 },
    { x: 0.3, y: -0.03, width: 1.6, height: 0.12 },
    { x: -0.85, y: 0.72, width: 1.4, height: 0.12 },
  ],
  [
    { x: -1.05, y: -0.52, width: 0.12, height: 1.72 },
    { x: -0.15, y: 0.52, width: 0.12, height: 1.72 },
    { x: 0.75, y: -0.72, width: 0.12, height: 1.32 },
  ],
  [
    { x: -1.05, y: -0.48, width: 0.14, height: 1.5, angle: -0.22 },
    { x: -0.15, y: 0.48, width: 0.14, height: 1.5, angle: 0.22 },
    { x: 0.78, y: -0.75, width: 0.14, height: 1.15, angle: -0.22 },
  ],
  [
    { x: -0.82, y: -0.35, width: 1.25, height: 0.13 },
    { x: 0.35, y: -0.35, width: 0.13, height: 1.15 },
    { x: -0.68, y: 0.65, width: 1.1, height: 0.13 },
  ],
  [
    { x: -1.05, y: -0.48, width: 0.14, height: 1.15, angle: -0.3 },
    { x: -0.15, y: 0.48, width: 0.14, height: 1.15, angle: 0.3 },
    { x: 0.78, y: -0.72, width: 0.14, height: 1.15, angle: -0.35 },
  ],
]
const goal = { x: 1.1, y: 0.72, radius: 0.5 }
const ballRadius = 0.2
const levelColors = ['#ffb85c', '#56d6c9', '#ff789d', '#72a9ff', '#c995ff']

function App() {
  const [name, setName] = useState('')
  const [text, setText] = useState('')
  const [messages, setMessages] = useState<Message[]>([])
  const [connected, setConnected] = useState(false)
  const [players, setPlayers] = useState<Players>({ x: null, y: null })
  const [myAxis, setMyAxis] = useState<Axis | null>(null)
  const [joinError, setJoinError] = useState('')
  const [level, setLevel] = useState(0)
  const [motionEnabled, setMotionEnabled] = useState(false)
  const [motionError, setMotionError] = useState('')
  const socketRef = useRef<WebSocket | null>(null)
  const tiltIntervalRef = useRef<number | null>(null)
  const motionBaselineRef = useRef<{ beta: number; gamma: number } | null>(null)
  const motionAxisRef = useRef<Axis | null>(null)
  const lastMotionSentRef = useRef(0)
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

  const handleDeviceOrientation = useCallback((event: DeviceOrientationEvent) => {
    if (
      motionAxisRef.current === null ||
      event.beta === null ||
      event.gamma === null
    ) return

    if (motionBaselineRef.current === null) {
      motionBaselineRef.current = { beta: event.beta, gamma: event.gamma }
      return
    }

    const now = performance.now()
    if (now - lastMotionSentRef.current < 50) return

    const baseline = motionBaselineRef.current
    const difference = motionAxisRef.current === 'x'
      ? event.gamma - baseline.gamma
      : event.beta - baseline.beta
    const angle = THREE.MathUtils.clamp(
      difference * Math.PI / 180 * 1.25,
      -0.55,
      0.55,
    )
    const socket = socketRef.current
    if (socket?.readyState !== WebSocket.OPEN) return

    socket.send(JSON.stringify({
      type: 'plate-tilt-set',
      axis: motionAxisRef.current,
      angle,
    }))
    lastMotionSentRef.current = now
  }, [])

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
          message.level >= 0 &&
          message.level < levels.length
        ) {
          rotationRef.current = message.rotation
          ballStateRef.current = message.ball
          setLevel(message.level)
          setWon(message.ball.won)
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
      if (tiltIntervalRef.current !== null) {
        window.clearInterval(tiltIntervalRef.current)
      }
      window.removeEventListener('deviceorientation', handleDeviceOrientation)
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
    scene.background = new THREE.Color('#211c35')

    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100)
    // View from the near edge; screen-right stays aligned with world X.
    camera.up.set(0, 0, 1)
    camera.position.set(0, -4.2, 6.4)
    camera.lookAt(0, 0, 0)

    const renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setSize(container.clientWidth, container.clientHeight)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.15
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    container.appendChild(renderer.domElement)

    const plate = new THREE.Group()
    scene.add(plate)
    plateRef.current = plate
    plate.rotation.set(rotationRef.current.x, rotationRef.current.y, 0)

    const levelWalls = levels[level]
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
      color: '#8b79dc',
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
      color: levelColors[level],
      roughness: 0.8,
    })
    const wallGeometries: THREE.BoxGeometry[] = []
    for (const wall of [...edgeWalls, ...levelWalls]) {
      const geometry = new THREE.BoxGeometry(wall.width, wall.height, 0.22)
      const mesh = new THREE.Mesh(geometry, wallMaterial)
      mesh.position.set(wall.x, wall.y, 0.11)
      mesh.rotation.z = wall.angle ?? 0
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

    scene.add(new THREE.HemisphereLight(0xfff0d8, 0x48385f, 1.25))
    scene.add(new THREE.AmbientLight(0xffffff, 0.75))

    const light = new THREE.DirectionalLight(0xfff4e3, 3)
    light.position.set(-3, 5, 6)
    light.castShadow = true
    light.shadow.mapSize.set(1024, 1024)
    light.shadow.camera.left = -3
    light.shadow.camera.right = 3
    light.shadow.camera.top = 3
    light.shadow.camera.bottom = -3
    light.shadow.radius = 5
    scene.add(light)

    const resizeObserver = new ResizeObserver(() => {
      const { clientWidth: width, clientHeight: height } = container
      if (!width || !height) return

      camera.aspect = width / height
      camera.updateProjectionMatrix()
      const verticalHalfFov = THREE.MathUtils.degToRad(camera.fov / 2)
      const horizontalHalfFov = Math.atan(Math.tan(verticalHalfFov) * camera.aspect)
      // Fit the board, walls and ball even when the plate is tilted.
      const distance = 2.8 / Math.sin(Math.min(verticalHalfFov, horizontalHalfFov))
      camera.position.set(0, -0.55 * distance, 0.835 * distance)
      camera.lookAt(0, 0, 0)
      renderer.setSize(width, height)
    })
    resizeObserver.observe(container)

    let animationId = 0
    const clock = new THREE.Clock()

    function animate() {
      animationId = requestAnimationFrame(animate)
      const delta = Math.min(clock.getDelta(), 0.05)
      const smoothing = 1 - Math.exp(-delta * 18)
      if (plateRef.current) {
        plateRef.current.rotation.x = THREE.MathUtils.lerp(
          plateRef.current.rotation.x,
          rotationRef.current.x,
          smoothing,
        )
        plateRef.current.rotation.y = THREE.MathUtils.lerp(
          plateRef.current.rotation.y,
          rotationRef.current.y,
          smoothing,
        )
      }
      if (ballRef.current) {
        ballRef.current.position.x = THREE.MathUtils.lerp(
          ballRef.current.position.x,
          ballStateRef.current.position.x,
          smoothing,
        )
        ballRef.current.position.y = THREE.MathUtils.lerp(
          ballRef.current.position.y,
          ballStateRef.current.position.y,
          smoothing,
        )
        ballRef.current.position.z = THREE.MathUtils.lerp(
          ballRef.current.position.z,
          ballStateRef.current.position.z,
          smoothing,
        )
        ballRef.current.rotation.x = THREE.MathUtils.lerp(
          ballRef.current.rotation.x,
          ballStateRef.current.rotation.x,
          smoothing,
        )
        ballRef.current.rotation.y = THREE.MathUtils.lerp(
          ballRef.current.rotation.y,
          ballStateRef.current.rotation.y,
          smoothing,
        )
      }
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

  useEffect(() => {
    if (myAxis) {
      sceneContainerRef.current?.closest('.game-stage')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      })
    }
  }, [myAxis])

  function resetGame() {
    if (socketRef.current?.readyState !== WebSocket.OPEN) return

    stopTilting()
    motionBaselineRef.current = null
    lastMotionSentRef.current = 0
    socketRef.current.send(JSON.stringify({ type: 'plate-reset' }))
  }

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

  function startTilting(axis: Axis, direction: number) {
    if (tiltIntervalRef.current !== null) {
      window.clearInterval(tiltIntervalRef.current)
    }
    tiltIntervalRef.current = window.setInterval(() => {
      tiltPlate(axis, direction)
    }, 110)
  }

  function stopTilting() {
    if (tiltIntervalRef.current !== null) {
      window.clearInterval(tiltIntervalRef.current)
      tiltIntervalRef.current = null
    }
  }

  async function toggleMotionControl() {
    if (motionEnabled) {
      window.removeEventListener('deviceorientation', handleDeviceOrientation)
      const axis = motionAxisRef.current
      if (axis && socketRef.current?.readyState === WebSocket.OPEN) {
        socketRef.current.send(JSON.stringify({
          type: 'plate-tilt-set',
          axis,
          angle: 0,
        }))
      }
      motionAxisRef.current = null
      motionBaselineRef.current = null
      setMotionEnabled(false)
      setMotionError('')
      return
    }

    if (!myAxis) return
    if (!window.isSecureContext) {
      setMotionError('Handy-Sensoren funktionieren nur über eine sichere HTTPS-Verbindung.')
      return
    }
    if (typeof DeviceOrientationEvent === 'undefined') {
      setMotionError('Dieses Gerät stellt keine Neigungssensoren bereit.')
      return
    }

    try {
      const orientationEvent = DeviceOrientationEvent as DeviceOrientationPermission
      if (orientationEvent.requestPermission) {
        const permission = await orientationEvent.requestPermission()
        if (permission !== 'granted') {
          setMotionError('Bitte erlaube den Zugriff auf die Bewegungssensoren.')
          return
        }
      }

      motionBaselineRef.current = null
      motionAxisRef.current = myAxis
      lastMotionSentRef.current = 0
      window.addEventListener('deviceorientation', handleDeviceOrientation)
      setMotionError('')
      setMotionEnabled(true)
    } catch (error) {
      console.error('Bewegungssensor konnte nicht aktiviert werden', error)
      setMotionError('Der Bewegungssensor konnte nicht gestartet werden.')
    }
  }

  return (
    <main className="chat">
      <header className="hero">
        <div>
          <p className="eyebrow">CO-OP ARCADE · ZWEI SPIELER</p>
          <h1>Connectionlost <span>Labyrinth</span></h1>
          <p className="hero-copy">Zwei Achsen. Eine Kugel. Bitte nicht streiten. 😄</p>
        </div>
        <div className={connected ? 'connection-pill is-connected' : 'connection-pill'}>
          <span className="connection-dot" />
          {connected ? 'Online' : 'Verbindung wird gesucht'}
        </div>
      </header>

      <label className="name-field">
        <span>Dein Spielername</span>
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={30}
          placeholder="Wie sollen wir dich nennen?"
        />
      </label>

      <section className="game-card" aria-label="Kugel-Labyrinth">
        <div className="game-heading">
          <div>
            <p className="eyebrow">DIE MISSION</p>
            <h2>Level {level}<span> / {levels.length - 1}</span></h2>
            <p className="level-name">{levelNames[level]}</p>
          </div>
          <div className="level-dots" aria-label={`Level ${level} von ${levels.length - 1}`}>
            {levels.map((_, index) => (
              <span
                key={index}
                className={index <= level ? 'level-dot is-active' : 'level-dot'}
              />
            ))}
          </div>
        </div>

        <div className={myAxis ? 'game-stage is-playing' : 'game-stage'}>
        <div
          ref={sceneContainerRef}
          className="three-scene"
          role="img"
          aria-label={`Physikalisches Kugellabyrinth, Level ${level} von ${levels.length - 1}, mit Zielloch`}
        />

      <section className="plate-players" aria-label="Steuerplätze für die Platte">
        <div className={myAxis === 'x' ? 'plate-player is-yours' : 'plate-player'}>
          <div className="player-axis">
            <span className="axis-icon axis-x">↔</span>
            <div>
              <strong>X-Achse</strong>
              <span>{players.x ?? 'Noch frei – schnapp sie dir!'}</span>
            </div>
          </div>
          {myAxis === 'x' ? (
            <div className="plate-controls" role="group" aria-label="X-Achse bewegen">
              <button
                type="button"
                disabled={!connected}
                onClick={() => tiltPlate('x', -1)}
                onPointerDown={() => startTilting('x', -1)}
                onPointerUp={stopTilting}
                onPointerLeave={stopTilting}
                onPointerCancel={stopTilting}
              >← Links</button>
              <button
                type="button"
                disabled={!connected}
                onClick={() => tiltPlate('x', 1)}
                onPointerDown={() => startTilting('x', 1)}
                onPointerUp={stopTilting}
                onPointerLeave={stopTilting}
                onPointerCancel={stopTilting}
              >Rechts →</button>
            </div>
          ) : (
            <button
              className="join-button"
              type="button"
              disabled={!connected || !name.trim() || Boolean(myAxis) || Boolean(players.x)}
              onClick={() => joinAxis('x')}
            >
              {players.x ? 'Schon vergeben 😎' : 'X-Team beitreten'}
            </button>
          )}
        </div>
        <div className={myAxis === 'y' ? 'plate-player is-yours' : 'plate-player'}>
          <div className="player-axis">
            <span className="axis-icon axis-y">↕</span>
            <div>
              <strong>Y-Achse</strong>
              <span>{players.y ?? 'Noch frei – schnapp sie dir!'}</span>
            </div>
          </div>
          {myAxis === 'y' ? (
            <div className="plate-controls" role="group" aria-label="Y-Achse bewegen">
              <button
                type="button"
                disabled={!connected}
                onClick={() => tiltPlate('y', -1)}
                onPointerDown={() => startTilting('y', -1)}
                onPointerUp={stopTilting}
                onPointerLeave={stopTilting}
                onPointerCancel={stopTilting}
              >↓ Runter</button>
              <button
                type="button"
                disabled={!connected}
                onClick={() => tiltPlate('y', 1)}
                onPointerDown={() => startTilting('y', 1)}
                onPointerUp={stopTilting}
                onPointerLeave={stopTilting}
                onPointerCancel={stopTilting}
              >Hoch ↑</button>
            </div>
          ) : (
            <button
              className="join-button"
              type="button"
              disabled={!connected || !name.trim() || Boolean(myAxis) || Boolean(players.y)}
              onClick={() => joinAxis('y')}
            >
              {players.y ? 'Schon vergeben 😎' : 'Y-Team beitreten'}
            </button>
          )}
        </div>
      </section>
        </div>

        <div className={won ? 'game-status game-won' : 'game-status'} role="status" aria-live="polite">
          <span className="status-emoji">{won ? '🎉' : '🎯'}</span>
          <span>
            {won
              ? level === levels.length - 1
                ? 'MEGA! Ihr habt alle fünf Level geschafft!'
                : `Level ${level} geschafft! Nächstes Level kommt gleich …`
              : 'Bringt die Kugel zum Loch. Die Wand ist stärker als dein Ego.'}
          </span>
        </div>
        <button
          type="button"
          className="reset-button"
          disabled={!connected}
          onClick={resetGame}
        >
          Auf Level 0 zurücksetzen
        </button>
        <p className="scene-hint">Tipp: Kleine Neigungen sind oft schlauer als Vollgas.</p>
      </section>

      {myAxis && <p className="role-note">✨ Du bist am Steuer der {myAxis.toUpperCase()}-Achse.</p>}
      {myAxis && (
        <section className="motion-control">
          <div>
            <strong>📱 Handy-Steuerung</strong>
            <span>
              {motionEnabled
                ? 'Bewege dein Handy vorsichtig – gerade halten ist die Mitte.'
                : 'Drehe dein Handy, um die Platte zu neigen.'}
            </span>
          </div>
          <button
            type="button"
            className={motionEnabled ? 'motion-button is-active' : 'motion-button'}
            onClick={toggleMotionControl}
          >
            {motionEnabled ? 'Sensor ausschalten' : 'Mit Handy steuern'}
          </button>
        </section>
      )}
      {motionError && <p className="join-error" role="alert">{motionError}</p>}
      {joinError && <p className="join-error" role="alert">{joinError}</p>}

      <details className="chat-drawer">
        <summary>💬 Team-Chat <span>{messages.length ? `${messages.length} Nachrichten` : 'Absprechen erlaubt!'}</span></summary>
        <section className="messages" role="log" aria-label="Chat">
          {messages.length === 0 && <p>Noch keine Nachrichten. Wer lenkt, wer bremst? 🤔</p>}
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
            placeholder="Sag deinem Team, was Sache ist …"
          />
          <button disabled={!connected || !name.trim() || !text.trim()}>Senden ✉</button>
        </form>
      </details>
    </main>
  )
}

export default App