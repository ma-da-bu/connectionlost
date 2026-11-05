import { WebSocket, WebSocketServer } from 'ws'

const server = new WebSocketServer({
  host: '0.0.0.0',
  port: 3000,
  maxPayload: 16 * 1024,
})

const rotation = { x: 0, y: 0 }
const players = { x: null, y: null }
const ball = {
  position: { x: -1.55, y: -1.05, z: 0.2 },
  velocity: { x: 0, y: 0, z: 0 },
  rotation: { x: 0, y: 0, z: 0 },
  falling: false,
  won: false,
}
const plateHalfWidth = 2
const plateHalfHeight = 1.5
const ballRadius = 0.2
const gravity = 9.81
const goal = { x: 1.5, y: 1.05, radius: 0.36 }
const mazeWalls = [
  { x: -0.9, y: -0.425, width: 0.12, height: 2.15 },
  { x: 0, y: 0.475, width: 0.12, height: 2.05 },
  { x: 0.9, y: -0.425, width: 0.12, height: 2.15 },
]

function rotateFromPlate(x, y, z) {
  const cosX = Math.cos(rotation.x)
  const sinX = Math.sin(rotation.x)
  const cosY = Math.cos(rotation.y)
  const sinY = Math.sin(rotation.y)

  return {
    x: cosY * x + sinY * sinX * y + sinY * cosX * z,
    y: cosX * y - sinX * z,
    z: -sinY * x + cosY * sinX * y + cosY * cosX * z,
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

server.on('connection', (socket) => {
  socket.on('error', console.error)
  socket.send(JSON.stringify({
    type: 'plate-state',
    rotation,
    ball: {
      position: rotateFromPlate(ball.position.x, ball.position.y, ballRadius),
      rotation: ball.rotation,
      won: ball.won,
    },
  }))
  sendPlayerState()

  socket.on('message', (raw) => {
    let data

    try {
      data = JSON.parse(raw.toString())
    } catch {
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
        players[data.axis]?.socket !== socket
      ) return
      rotation[data.axis] = Math.max(
        -0.7,
        Math.min(0.7, rotation[data.axis] + data.direction * Math.PI / 36),
      )
      sendSceneState()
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

  if (!ball.falling && !ball.won) {
    const accelerationX = (5 / 7) * gravity * Math.sin(rotation.y)
    const accelerationY = -(5 / 7) * gravity * Math.sin(rotation.x) * Math.cos(rotation.y)
    ball.velocity.x = (ball.velocity.x + accelerationX * delta) * 0.998
    ball.velocity.y = (ball.velocity.y + accelerationY * delta) * 0.998
    ball.position.x += ball.velocity.x * delta
    ball.position.y += ball.velocity.y * delta
    ball.rotation.x += ball.velocity.y * delta / ballRadius
    ball.rotation.y -= ball.velocity.x * delta / ballRadius

    for (const wall of mazeWalls) {
      const nearestX = Math.max(
        wall.x - wall.width / 2,
        Math.min(ball.position.x, wall.x + wall.width / 2),
      )
      const nearestY = Math.max(
        wall.y - wall.height / 2,
        Math.min(ball.position.y, wall.y + wall.height / 2),
      )
      let normalX = ball.position.x - nearestX
      let normalY = ball.position.y - nearestY
      const distance = Math.hypot(normalX, normalY)
      if (distance >= ballRadius) continue

      let penetration = ballRadius - distance
      if (distance === 0) {
        const pushX = wall.width / 2 + ballRadius - Math.abs(ball.position.x - wall.x)
        const pushY = wall.height / 2 + ballRadius - Math.abs(ball.position.y - wall.y)
        if (pushX < pushY) {
          normalX = ball.position.x < wall.x ? -1 : 1
          normalY = 0
          penetration = pushX
        } else {
          normalX = 0
          normalY = ball.position.y < wall.y ? -1 : 1
          penetration = pushY
        }
      } else {
        normalX /= distance
        normalY /= distance
      }

      ball.position.x += normalX * penetration
      ball.position.y += normalY * penetration
      const velocityIntoWall = ball.velocity.x * normalX + ball.velocity.y * normalY
      if (velocityIntoWall < 0) {
        ball.velocity.x -= velocityIntoWall * normalX
        ball.velocity.y -= velocityIntoWall * normalY
      }
    }

    if (
      Math.hypot(ball.position.x - goal.x, ball.position.y - goal.y) <=
      goal.radius - ballRadius
    ) {
      Object.assign(ball.position, rotateFromPlate(ball.position.x, ball.position.y, ballRadius))
      Object.assign(ball.velocity, rotateFromPlate(ball.velocity.x, ball.velocity.y, 0))
      ball.falling = true
      ball.won = true
    }

    if (
      !ball.won &&
      (
        Math.abs(ball.position.x) >= plateHalfWidth - ballRadius ||
        Math.abs(ball.position.y) >= plateHalfHeight - ballRadius
      )
    ) {
      const worldPosition = rotateFromPlate(ball.position.x, ball.position.y, ballRadius)
      const worldVelocity = rotateFromPlate(ball.velocity.x, ball.velocity.y, 0)
      Object.assign(ball.position, worldPosition)
      Object.assign(ball.velocity, worldVelocity)
      ball.falling = true
    }
  } else if (ball.falling) {
    ball.velocity.z -= gravity * delta
    ball.position.x += ball.velocity.x * delta
    ball.position.y += ball.velocity.y * delta
    ball.position.z += ball.velocity.z * delta
    ball.rotation.x += ball.velocity.y * delta / ballRadius
    ball.rotation.y -= ball.velocity.x * delta / ballRadius

    if (ball.position.z < -5 && !ball.won) {
      ball.position.x = -1.55
      ball.position.y = -1.05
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