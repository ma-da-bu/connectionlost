import { WebSocket, WebSocketServer } from 'ws'

const server = new WebSocketServer({
  host: '0.0.0.0',
  port: 3000,
  maxPayload: 16 * 1024,
})

const levelWalls = [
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
const start = { x: -1.55, y: -1.05 }
const goal = { x: 1.1, y: 0.72, radius: 0.5 }
const levelStarts = [
  start,
  start,
  start,
  { x: -1.48, y: -1.05 },
  start,
]
const levels = levelWalls.map((walls, index) => ({
  walls,
  start: levelStarts[index],
  goal,
}))
const rotation = { x: 0, y: 0 }
const players = { x: null, y: null }
let levelIndex = 0
let wonAt = 0
const levelCount = levels.length
const currentLevel = () => levels[levelIndex]
const ball = {
  position: { x: start.x, y: start.y, z: 0.2 },
  velocity: { x: 0, y: 0, z: 0 },
  rotation: { x: 0, y: 0, z: 0 },
  falling: false,
  won: false,
}
const ballRadius = 0.2
const gravity = 9.81
const edgeWalls = [
  { x: 0, y: -1.44, width: 4, height: 0.12 },
  { x: 0, y: 1.44, width: 4, height: 0.12 },
  { x: -1.94, y: 0, width: 0.12, height: 3 },
  { x: 1.94, y: 0, width: 0.12, height: 3 },
]

function rotateFromPlate(x, y, z) {
  const cosX = Math.cos(rotation.x)
  const sinX = Math.sin(rotation.x)
  const cosY = Math.cos(rotation.y)
  const sinY = Math.sin(rotation.y)

  return {
    // Match Three.js Euler order XYZ (Rx * Ry).
    x: cosY * x + sinY * z,
    y: sinX * sinY * x + cosX * y - sinX * cosY * z,
    z: -cosX * sinY * x + sinX * y + cosX * cosY * z,
  }
}

function sendSceneState() {
  const position = ball.falling
    ? ball.position
    : rotateFromPlate(ball.position.x, ball.position.y, ballRadius)
  const state = JSON.stringify({
    type: 'plate-state',
    rotation,
    ball: { position, rotation: ball.rotation, won: ball.won },
    level: levelIndex,
  })
  for (const client of server.clients) {
    if (client.readyState === WebSocket.OPEN) client.send(state)
  }
}

function sendPlayerState() {
  for (const client of server.clients) {
    if (client.readyState !== WebSocket.OPEN) continue

    const yourAxis = players.x?.socket === client
      ? 'x'
      : players.y?.socket === client
        ? 'y'
        : null
    client.send(JSON.stringify({
      type: 'plate-players',
      players: {
        x: players.x?.name ?? null,
        y: players.y?.name ?? null,
      },
      yourAxis,
    }))
  }
}

function resolveWallCollision(wall) {
  const angle = wall.angle ?? 0
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const offsetX = ball.position.x - wall.x
  const offsetY = ball.position.y - wall.y
  const localX = cos * offsetX + sin * offsetY
  const localY = -sin * offsetX + cos * offsetY
  const nearestX = Math.max(
    -wall.width / 2,
    Math.min(localX, wall.width / 2),
  )
  const nearestY = Math.max(
    -wall.height / 2,
    Math.min(localY, wall.height / 2),
  )
  let normalX = localX - nearestX
  let normalY = localY - nearestY
  const distance = Math.hypot(normalX, normalY)
  if (distance >= ballRadius) return

  let penetration = ballRadius - distance
  if (distance === 0) {
    const pushX = wall.width / 2 + ballRadius - Math.abs(localX)
    const pushY = wall.height / 2 + ballRadius - Math.abs(localY)
    if (pushX < pushY) {
      normalX = localX < 0 ? -1 : 1
      normalY = 0
      penetration = pushX
    } else {
      normalX = 0
      normalY = localY < 0 ? -1 : 1
      penetration = pushY
    }
  } else {
    normalX /= distance
    normalY /= distance
  }

  const worldNormalX = cos * normalX - sin * normalY
  const worldNormalY = sin * normalX + cos * normalY
  ball.position.x += worldNormalX * penetration
  ball.position.y += worldNormalY * penetration

  const normalSpeed = ball.velocity.x * worldNormalX + ball.velocity.y * worldNormalY
  if (normalSpeed < 0) {
    const tangentX = ball.velocity.x - normalSpeed * worldNormalX
    const tangentY = ball.velocity.y - normalSpeed * worldNormalY
    const bounceSpeed = -normalSpeed * 0.16
    ball.velocity.x = worldNormalX * bounceSpeed + tangentX * 0.985
    ball.velocity.y = worldNormalY * bounceSpeed + tangentY * 0.985
  }
}

server.on('connection', (socket) => {
  socket.on('error', console.error)
  socket.send(JSON.stringify({
    type: 'plate-state',
    rotation,
    ball: {
      position: ball.falling
        ? ball.position
        : rotateFromPlate(ball.position.x, ball.position.y, ballRadius),
      rotation: ball.rotation,
      won: ball.won,
    },
    level: levelIndex,
  }))
  sendPlayerState()

  socket.on('message', (raw) => {
    let data

    try {
      data = JSON.parse(raw.toString())
    } catch {
      return
    }

    if (data?.type === 'plate-reset') {
      levelIndex = 0
      wonAt = 0
      rotation.x = 0
      rotation.y = 0
      Object.assign(ball.position, { ...currentLevel().start, z: ballRadius })
      Object.assign(ball.velocity, { x: 0, y: 0, z: 0 })
      Object.assign(ball.rotation, { x: 0, y: 0, z: 0 })
      ball.falling = false
      ball.won = false
      sendSceneState()
      return
    }

    if (data?.type === 'plate-join') {
      if (
        (data.axis !== 'x' && data.axis !== 'y') ||
        typeof data.name !== 'string'
      ) return

      const name = data.name.trim().slice(0, 30)
      if (!name) {
        socket.send(JSON.stringify({
          type: 'plate-join-error',
          text: 'Bitte gib zuerst deinen Namen ein.',
        }))
        return
      }

      if (players.x?.socket === socket || players.y?.socket === socket) return
      if (players[data.axis]) {
        socket.send(JSON.stringify({
          type: 'plate-join-error',
          text: `Der Platz für die ${data.axis.toUpperCase()}-Achse ist bereits belegt.`,
        }))
        return
      }

      players[data.axis] = { socket, name }
      sendPlayerState()
      return
    }

    if (data?.type === 'plate-tilt') {
      if (
        (data.axis !== 'x' && data.axis !== 'y') ||
        (data.direction !== -1 && data.direction !== 1) ||
        ball.won ||
        players[data.axis]?.socket !== socket
      ) return
      // Player axes describe ball movement, rather than Euler rotation axes.
      const rotationAxis = data.axis === 'x' ? 'y' : 'x'
      const direction = data.axis === 'x' ? data.direction : -data.direction
      rotation[rotationAxis] = Math.max(
        -0.7,
        Math.min(0.7, rotation[rotationAxis] + direction * Math.PI / 90),
      )
      sendSceneState()
      return
    }

    if (data?.type === 'plate-tilt-set') {
      if (
        (data.axis !== 'x' && data.axis !== 'y') ||
        !Number.isFinite(data.angle) ||
        ball.won ||
        players[data.axis]?.socket !== socket
      ) return

      const rotationAxis = data.axis === 'x' ? 'y' : 'x'
      const angle = data.axis === 'x' ? data.angle : -data.angle
      rotation[rotationAxis] = Math.max(-0.55, Math.min(0.55, angle))
      return
    }

    if (
      !data ||
      typeof data.name !== 'string' ||
      typeof data.text !== 'string'
    ) return

    const name = data.name.trim().slice(0, 30)
    const text = data.text.trim().slice(0, 2000)

    if (!name || !text) return

    const message = JSON.stringify({ name, text })

    for (const client of server.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(message)
      }
    }
  })

  socket.on('close', () => {
    let changed = false
    for (const axis of ['x', 'y']) {
      if (players[axis]?.socket === socket) {
        players[axis] = null
        changed = true
      }
    }
    if (changed) sendPlayerState()
  })
})

let previousPhysicsTime = Date.now()
let lastBroadcastTime = 0

setInterval(() => {
  const now = Date.now()
  const delta = Math.min((now - previousPhysicsTime) / 1000, 0.05)
  previousPhysicsTime = now

  if (ball.won && levelIndex < levelCount - 1 && now - wonAt >= 1800) {
    levelIndex += 1
    rotation.x = 0
    rotation.y = 0
    ball.position.x = currentLevel().start.x
    ball.position.y = currentLevel().start.y
    ball.position.z = ballRadius
    ball.velocity.x = 0
    ball.velocity.y = 0
    ball.velocity.z = 0
    ball.rotation.x = 0
    ball.rotation.y = 0
    ball.rotation.z = 0
    ball.falling = false
    ball.won = false
  }

  if (!ball.falling && !ball.won) {
    const accelerationX = (5 / 7) * gravity * Math.cos(rotation.x) * Math.sin(rotation.y)
    const accelerationY = -(5 / 7) * gravity * Math.sin(rotation.x)
    const walls = [...edgeWalls, ...currentLevel().walls]
    // Limit travel per step as well as elapsed time to prevent tunnelling.
    const maxSpeed = Math.hypot(ball.velocity.x, ball.velocity.y)
      + Math.hypot(accelerationX, accelerationY) * delta
    const steps = Math.max(
      1,
      Math.ceil(delta * 120),
      Math.ceil(maxSpeed * delta / (ballRadius * 0.25)),
    )
    const step = delta / steps

    for (let index = 0; index < steps && !ball.won; index += 1) {
      ball.velocity.x = (ball.velocity.x + accelerationX * step) * Math.exp(-0.12 * step)
      ball.velocity.y = (ball.velocity.y + accelerationY * step) * Math.exp(-0.12 * step)
      ball.position.x += ball.velocity.x * step
      ball.position.y += ball.velocity.y * step

      for (let pass = 0; pass < 2; pass += 1) {
        for (const wall of walls) resolveWallCollision(wall)
      }

      ball.rotation.x += ball.velocity.y * step / ballRadius
      ball.rotation.y -= ball.velocity.x * step / ballRadius

      const { goal } = currentLevel()
      if (
        Math.hypot(ball.position.x - goal.x, ball.position.y - goal.y) <=
        goal.radius - ballRadius
      ) {
        Object.assign(ball.position, rotateFromPlate(ball.position.x, ball.position.y, ballRadius))
        Object.assign(ball.velocity, rotateFromPlate(ball.velocity.x, ball.velocity.y, 0))
        ball.falling = true
        ball.won = true
        wonAt = now
      }
    }
  } else if (ball.falling && (!ball.won || ball.position.z > -5)) {
    ball.velocity.z -= gravity * delta
    ball.position.x += ball.velocity.x * delta
    ball.position.y += ball.velocity.y * delta
    ball.position.z += ball.velocity.z * delta
    ball.rotation.x += ball.velocity.y * delta / ballRadius
    ball.rotation.y -= ball.velocity.x * delta / ballRadius

    if (ball.position.z < -5 && !ball.won) {
      ball.position.x = currentLevel().start.x
      ball.position.y = currentLevel().start.y
      ball.position.z = ballRadius
      ball.velocity.x = 0
      ball.velocity.y = 0
      ball.velocity.z = 0
      ball.rotation.x = 0
      ball.rotation.y = 0
      ball.rotation.z = 0
      ball.falling = false
    }
  }

  if (now - lastBroadcastTime >= 33) {
    sendSceneState()
    lastBroadcastTime = now
  }
}, 16)

setInterval(() => {
  for (const socket of server.clients) {
    if (socket.readyState === WebSocket.OPEN) socket.ping()
  }
}, 30_000)