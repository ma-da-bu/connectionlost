import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import './App.css'

type Message = {
  name: string
  text: string
}

function App() {
  const [name, setName] = useState('')
  const [text, setText] = useState('')
  const [messages, setMessages] = useState<Message[]>([])
  const [connected, setConnected] = useState(false)
  const socketRef = useRef<WebSocket | null>(null)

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
    </main>
  )
}

export default App