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

function App() {
  const [name, setName] = useState('')
  const [text, setText] = useState('')
  const [messages, setMessages] = useState<Message[]>([])
  const [connected, setConnected] = useState(false)
  const [players, setPlayers] = useState<Players>({ x: null, y: null })
  const [myAxis, setMyAxis] = useState<Axis | null>(null)
  const [joinError, setJoinError] = useState('')
  const socketRef = useRef<WebSocket | null>(null)
  const sceneContainerRef = useRef<HTMLDivElement | null>(null)
  const cubeRef = useRef<THREE.Mesh | null>(null)
  const rotationRef = useRef({ x: 0.3, y: 0.4 })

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
          message?.type === 'cube' &&
          Number.isFinite(message.rotation?.x) &&
          Number.isFinite(message.rotation?.y)
        ) {
          const { x, y } = message.rotation
          rotationRef.current = { x, y }
          cubeRef.current?.rotation.set(x, y, 0)
          return
        }

        if (
          message?.type === 'cube-players' &&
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

        if (message?.type === 'cube-join-error' && typeof message.text === 'string') {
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

    const camera = new THREE.PerspectiveCamera(
      45,
      container.clientWidth / container.clientHeight,
      0.1,
      100
    )
    camera.position.z = 4

    const renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setSize(container.clientWidth, container.clientHeight)
    container.appendChild(renderer.domElement)

    const geometry = new THREE.BoxGeometry()
    const material = new THREE.MeshStandardMaterial({ color: '#69b7ff' })
    const cube = new THREE.Mesh(geometry, material)
    scene.add(cube)
    cubeRef.current = cube
    cube.rotation.set(rotationRef.current.x, rotationRef.current.y, 0)

    scene.add(new THREE.AmbientLight(0xffffff, 1.5))

    const light = new THREE.DirectionalLight(0xffffff, 3)
    light.position.set(2, 3, 4)
    scene.add(light)

    const resizeObserver = new ResizeObserver(() => {
      const { clientWidth: width, clientHeight: height } = container
      if (!width || !height) return

      camera.aspect = width / height
      camera.updateProjectionMatrix()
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
      cubeRef.current = null
      resizeObserver.disconnect()
      geometry.dispose()
      material.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [])

  function joinAxis(axis: Axis) {
    if (
      !name.trim() ||
      socketRef.current?.readyState !== WebSocket.OPEN ||
      myAxis
    ) return

    setJoinError('')
    socketRef.current.send(JSON.stringify({
      type: 'cube-join',
      axis,
      name: name.trim(),
    }))
  }

  function tiltCube(axis: Axis, direction: number) {
    if (
      myAxis !== axis ||
      socketRef.current?.readyState !== WebSocket.OPEN
    ) return

    socketRef.current.send(JSON.stringify({ type: 'cube-tilt', axis, direction }))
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

      <h2>3D-Szene</h2>
      <div
        ref={sceneContainerRef}
        className="three-scene"
        role="img"
        aria-label="Von zwei Personen über Buttons kippbarer 3D-Würfel"
      />
      <section className="cube-players" aria-label="Würfelplätze">
        <div className="cube-player">
          <div>
            <strong>X-Achse</strong>
            <span>{players.x ?? 'Noch frei'}</span>
          </div>
          {myAxis === 'x' ? (
            <div className="cube-controls" role="group" aria-label="X-Achse bewegen">
              <button type="button" disabled={!connected} onClick={() => tiltCube('x', -1)}>
                X −15°
              </button>
              <button type="button" disabled={!connected} onClick={() => tiltCube('x', 1)}>
                X +15°
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={!connected || !name.trim() || Boolean(myAxis) || Boolean(players.x)}
              onClick={() => joinAxis('x')}
            >
              {players.x ? 'X-Platz belegt' : 'Für X beitreten'}
            </button>
          )}
        </div>
        <div className="cube-player">
          <div>
            <strong>Y-Achse</strong>
            <span>{players.y ?? 'Noch frei'}</span>
          </div>
          {myAxis === 'y' ? (
            <div className="cube-controls" role="group" aria-label="Y-Achse bewegen">
              <button type="button" disabled={!connected} onClick={() => tiltCube('y', -1)}>
                Y −15°
              </button>
              <button type="button" disabled={!connected} onClick={() => tiltCube('y', 1)}>
                Y +15°
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={!connected || !name.trim() || Boolean(myAxis) || Boolean(players.y)}
              onClick={() => joinAxis('y')}
            >
              {players.y ? 'Y-Platz belegt' : 'Für Y beitreten'}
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