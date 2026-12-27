import { BrowserRouter, HashRouter, Link, NavLink, Navigate, Route, Routes } from 'react-router-dom'
import Check from './pages/Check'
import HowItWorks from './pages/HowItWorks'

// hash links let a copy of the site run from a folder, without a server sending every page to index.html
const Router = import.meta.env.VITE_HASH_LINKS ? HashRouter : BrowserRouter

export default function App() {
  return (
    <Router>
      <header className="top">
        <Link className="name" to="/">SNARE</Link>
        <nav>
          <NavLink to="/" end>Check an ad</NavLink>
          <NavLink to="/how-it-works">How it works</NavLink>
        </nav>
      </header>
      <Routes>
        <Route path="/" element={<Check />} />
        <Route path="/how-it-works" element={<HowItWorks />} />
        <Route path="/why" element={<Navigate to="/how-it-works" replace />} />
        <Route path="/about-us" element={<Navigate to="/how-it-works" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <footer>
        Made by <a href="https://github.com/svnsvnsvn">Ann Ubaka</a> and <a href="https://github.com/Elias-Missa">Elias Missa</a>. The code is <a href="https://github.com/svnsvnsvn/SNARE">on GitHub</a>.
      </footer>
    </Router>
  )
}
