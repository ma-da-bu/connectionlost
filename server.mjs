import { WebSocketServer } from 'ws'

const server = new WebSocketServer({
  host: '0.0.0.0',
  port: 3000,
})

server.on('connection', (socket) => {
  socket.on('error', console.error)
  socket.send('Verbindung steht!')

  socket.on('message', (message) => {
    socket.send(`Empfangen: ${message.toString()}`)
  })
})

setInterval(() => {
  for (const socket of server.clients) {
    if (socket.readyState === 1) socket.ping()
  }
}, 30_000)