import React from 'react'
import ReactDOM from 'react-dom/client'
import { bind, setTheme, setVolume } from '@anaarsonist/ruido'
import { wood } from '@anaarsonist/ruido/themes'
import '@fontsource-variable/hanken-grotesk/wght.css'
import '@fontsource/gowun-batang/latin-400.css'
import './styles.css'
import App from './App.jsx'

setTheme(wood)
setVolume(1)
bind()

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
