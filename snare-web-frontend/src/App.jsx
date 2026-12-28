import { useEffect, useState } from 'react'
import { play, setEnabled } from '@anaarsonist/ruido'
import Checker from './Checker'
import Landing from './Landing'

function useShade() {
  const [light, setLight] = useState(() => { try { return localStorage.getItem('shade') === 'light' } catch { return false } })
  useEffect(() => {
    document.documentElement.toggleAttribute('data-light', light)
    try { localStorage.setItem('shade', light ? 'light' : 'dark') } catch { /* fine, it just won't remember */ }
  }, [light])
  return [light, () => setLight((v) => !v)]
}

function useSound() {
  const [on, setOn] = useState(() => { try { return localStorage.getItem('sound') !== 'off' } catch { return true } })
  useEffect(() => {
    setEnabled(on)
    try { localStorage.setItem('sound', on ? 'on' : 'off') } catch { /* fine, it just won't remember */ }
  }, [on])
  const flip = () => {
    const next = !on
    setOn(next)
    setEnabled(next)
    if (next) play('toggle', { emphasis: 'normal' })
  }
  return [on, flip]
}

// two pages, the front one and #check
function usePage() {
  const read = () => (window.location.hash === '#check' ? 'check' : 'home')
  const [page, setPage] = useState(read)
  useEffect(() => {
    const go = () => { setPage(read()); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', go)
    return () => window.removeEventListener('hashchange', go)
  }, [])
  useEffect(() => { document.documentElement.dataset.page = page }, [page])
  return page
}

export default function App() {
  const page = usePage()
  const [light, flip] = useShade()
  const [soundOn, flipSound] = useSound()
  return (
    <>
      <header>
        <a className="mark" href="#" data-ruido="tap" data-ruido-emphasis="normal">
          <svg viewBox="-32 -32 64 62" width="26" height="25" aria-hidden="true">
            <g className="legs"><path d="M-10-5Q-19-17-27-5M-12 0Q-25-7-30 7M-12 5Q-25 5-26 18M-8 9Q-18 14-16 25M10-5Q20-16 27-3M12 0Q26-6 30 8M12 5Q24 6 25 19M8 9Q17 15 14 26" /></g>
            <ellipse className="body" rx="16" ry="15.5" />
          </svg>
          snare
        </a>
        <nav>
          <a href="https://github.com/svnsvnsvn/SNARE" data-ruido="tap" data-ruido-emphasis="normal">code</a>
          <button type="button" onClick={flipSound} aria-pressed={soundOn}>{soundOn ? 'sound' : 'muted'}</button>
          <button type="button" onClick={flip} data-ruido="toggle" data-ruido-emphasis="normal">{light ? 'dark' : 'light'}</button>
        </nav>
      </header>
      {page === 'check' ? (
        <main>
          <h1>Check an ad</h1>
          <Checker />
        </main>
      ) : <main className="front"><Landing light={light} /></main>}
    </>
  )
}
