import { useEffect, useMemo, useState } from 'react'

// how many of the 2,102 ads each mix of models flagged, worked out from the counts in notebooks/snare.ipynb
const mix = [
  { n: 52, by: 'fdl' }, { n: 134, by: 'fd' }, { n: 5, by: 'fl' }, { n: 100, by: 'dl' },
  { n: 105, by: 'f' }, { n: 175, by: 'd' }, { n: 54, by: 'l' }, { n: 1477, by: '' },
]
const models = [
  { id: 'fdl', name: 'All three', n: 52, how: 'The ads every model agreed were unusual.' },
  { id: 'f', name: 'Isolation Forest', n: 296, how: 'Splits the ads at random. The ones that end up alone quickly are unusual.' },
  { id: 'd', name: 'DBSCAN', n: 461, how: 'Groups ads that sit close together. The ones left without a group are unusual.' },
  { id: 'l', name: 'Local Outlier Factor', n: 211, how: 'Compares each ad with its 20 nearest neighbors. The ones far from them are unusual.' },
]

// the same shuffle every time, so the page of ads doesn't jump around
function page() {
  const all = mix.flatMap(({ n, by }) => Array(n).fill(by))
  let s = 7
  for (let i = all.length - 1; i > 0; i--) {
    s = (s * 48271) % 2147483647
    const j = s % (i + 1);
    [all[i], all[j]] = [all[j], all[i]]
  }
  return all
}

const W = 15, H = 21

// fewer across on a phone so each ad stays big enough to see
function useCols() {
  const small = '(max-width: 640px)'
  const [is, setIs] = useState(() => window.matchMedia(small).matches)
  useEffect(() => {
    const m = window.matchMedia(small)
    const f = () => setIs(m.matches)
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [])
  return is ? 44 : 86
}

export default function HowItWorks() {
  const [on, setOn] = useState('fdl')
  const ads = useMemo(page, [])
  const COLS = useCols()
  const m = models.find((x) => x.id === on)
  const hit = (by) => [...on].every((c) => by.includes(c))
  const at = (i) => [(i % COLS) * W, Math.floor(i / COLS) * H]
  const path = (want) => ads.reduce((d, by, i) => {
    if (hit(by) !== want) return d
    const [x, y] = at(i)
    return d + `M${x} ${y}h11v16h-11z`
  }, '')
  return (
    <main className="how">
      <h1>How unusual are 2,102 Florida rental ads?</h1>
      <div className="picks">
        <div role="group" aria-label="Which model">
          {models.map((x) => <button key={x.id} type="button" aria-pressed={on === x.id} onClick={() => setOn(x.id)}>{x.name}</button>)}
        </div>
      </div>
      <p className="found"><b>{m.n}</b><span>{m.how}</span></p>
      <svg className="page" viewBox={`0 0 ${COLS * W - 4} ${Math.ceil(ads.length / COLS) * H - 5}`} role="img" aria-label={`${m.n} of 2,102 ads flagged by ${m.name}`}>
        <path className="quiet" d={path(false)} />
        <path className="hit" d={path(true)} />
      </svg>

      <div className="read">
        <section>
          <h2>What the models learned</h2>
          <p>We saved the ads from Craigslist between April and July 2025 and described each one in numbers, like rent, size, how far it sits from the city center and how much the ad shouts.</p>
          <p>Distance stood out most. The 52 ads averaged 30 km from the center of their city. Ads no model flagged averaged 5.</p>
          <p>Low rent didn’t. The 52 asked $2,057 on average and the ads no model flagged asked $1,748. Unusual isn’t the same as fake and nobody has labeled which of these ads were scams, so we can’t say how often the models are right.</p>
        </section>
        <section>
          <h2>What the ad checker does</h2>
          <p>The page where you paste an ad uses written rules. It looks for rent far below those 2,102 ads and for the warning signs the <a href="https://consumer.ftc.gov/articles/rental-listing-scams">FTC describes</a>: money you can’t get back, a home you can’t see and an owner you can’t meet.</p>
          <p>The three models aren’t connected to it yet. What you paste is read in your browser and isn’t saved. A link goes to the SNARE server, which opens the ad for you.</p>
        </section>
      </div>
    </main>
  )
}
