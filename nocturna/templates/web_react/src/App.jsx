import { useState } from 'react'

export default function App() {
  const [items, setItems] = useState([])
  const [text, setText] = useState('')

  const add = () => {
    if (!text.trim()) return
    setItems([...items, { id: Date.now(), text, done: false }])
    setText('')
  }

  const toggle = (id) =>
    setItems(items.map((it) => (it.id === id ? { ...it, done: !it.done } : it)))

  return (
    <main className="app">
      <h1>🌙 {{TITLE}}</h1>
      <p>{{DESCRIPTION}}</p>
      <div className="row">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
          placeholder="Ajouter un élément…"
        />
        <button onClick={add}>Ajouter</button>
      </div>
      <ul>
        {items.map((it) => (
          <li key={it.id} onClick={() => toggle(it.id)} className={it.done ? 'done' : ''}>
            {it.text}
          </li>
        ))}
      </ul>
    </main>
  )
}
