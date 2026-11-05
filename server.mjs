import { WebSocket, WebSocketServer } from 'ws'

const server = new WebSocketServer({
  host: '0.0.0.0',
  port: 3000,
  maxPayload: 16 * 1024,
})

const rotation = { x: 0.3, y: 0.4 }

server.on('connection', (socket) => {
  socket.on('error', console.error)
  socket.send(JSON.stringify({ type: 'cube', rotation }))

  socket.on('message', (raw) => {
    let data

    try {
      data = JSON.parse(raw.toString())
    } catch {
      return
    }

    if (data?.type === 'cube-tilt') {
      if (
        (data.axis !== 'x' && data.axis !== 'y') ||
        (data.direction !== -1 && data.direction !== 1)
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
})

setInterval(() => {
  for (const socket of server.clients) {
    if (socket.readyState === WebSocket.OPEN) socket.ping()
  }
}, 30_000)