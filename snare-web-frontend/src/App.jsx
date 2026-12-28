import { useEffect, useState } from 'react'
import { play, setEnabled } from '@anaarsonist/ruido'
import Checker from './Checker'
import Field from './Field'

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

export default function App() {
  const [light, flip] = useShade()
  const [soundOn, flipSound] = useSound()
  return (
    <>
      <header>
        <a className="mark" href="#top" data-ruido="tap" data-ruido-emphasis="normal">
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
      <main id="top">
        <h1>Is this rental ad a scam?</h1>
        <p>SNARE began as a hackathon project. I saved 5,692 rental ads from Craigslist across 281 cities and went looking for the ones that didn’t fit in. Now it can read an ad for you. It ties a thread around anything that sounds like a scam.</p>
        <Checker />

        <h2>The 5,692 ads</h2>
        <Field />
        <p>The 190 sat 82 km from the center of their city on average. The ads no model picked sat 6 km away. The odd ones weren’t cheaper though. They asked $3,002 on average and the unpicked ones asked $1,629.</p>

        <h2>What it can’t tell you</h2>
        <p>Odd isn’t the same as fake. Nobody has gone through these ads and marked the real scams, so I can’t say how often the models are right.</p>
        <p>When the SNARE server is running, it also sends the ad to whichever saved models can score a single listing. Without it, the checker uses written rules in your browser: rent far below the saved ads and the warning signs in the <a href="https://consumer.ftc.gov/articles/rental-listing-scams">FTC’s guide to rental scams</a>. Nothing is saved. A link goes to the server so it can open the ad for you.</p>
      </main>
    </>
  )
}
