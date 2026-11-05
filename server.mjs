import { WebSocket, WebSocketServer } from 'ws'

const server = new WebSocketServer({
  host: '0.0.0.0',
  port: 3000,
  maxPayload: 16 * 1024,
})

const rotation = { x: 0.3, y: 0.4 }
const players = { x: null, y: null }

function sendPlayerState() {
  for (const client of server.clients) {
    if (client.readyState !== WebSocket.OPEN) continue

    const yourAxis = players.x?.socket === client
      ? 'x'
      : players.y?.socket === client
        ? 'y'
        : null
    client.send(JSON.stringify({
      type: 'cube-players',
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
  socket.send(JSON.stringify({ type: 'cube', rotation }))
  sendPlayerState()

  socket.on('message', (raw) => {
    let data

    try {
      data = JSON.parse(raw.toString())
    } catch {
      return
    }

    if (data?.type === 'cube-join') {
      if (
        (data.axis !== 'x' && data.axis !== 'y') ||
        typeof data.name !== 'string'
      ) return

      const name = data.name.trim().slice(0, 30)
      if (!name) {
        socket.send(JSON.stringify({
          type: 'cube-join-error',
          text: 'Bitte gib zuerst deinen Namen ein.',
        }))
        return
      }

      if (players.x?.socket === socket || players.y?.socket === socket) return
      if (players[data.axis]) {
        socket.send(JSON.stringify({
          type: 'cube-join-error',
          text: `Der Platz für die ${data.axis.toUpperCase()}-Achse ist bereits belegt.`,
        }))
        return
      }

      players[data.axis] = { socket, name }
      sendPlayerState()
      return
    }

    if (data?.type === 'cube-tilt') {
      if (
        (data.axis !== 'x' && data.axis !== 'y') ||
        (data.direction !== -1 && data.direction !== 1) ||
        players[data.axis]?.socket !== socket
      ) return
      rotation[data.axis] += data.direction * Math.PI / 12
      const update = JSON.stringify({ type: 'cube', rotation })
      for (const client of server.clients) {
        if (client.readyState === WebSocket.OPEN) client.send(update)
      }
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

setInterval(() => {
  for (const socket of server.clients) {
    if (socket.readyState === WebSocket.OPEN) socket.ping()
  }
}, 30_000)