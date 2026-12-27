import { useEffect, useMemo, useState } from 'react'

// how many of the 2,102 ads each mix of models flagged, worked out from the counts in notebooks/snare.ipynb
const mix = [
  { n: 52, by: 'fdl' }, { n: 134, by: 'fd' }, { n: 5, by: 'fl' }, { n: 100, by: 'dl' },
  { n: 105, by: 'f' }, { n: 175, by: 'd' }, { n: 54, by: 'l' }, { n: 1477, by: '' },
]
const how = {
  fdl: 'The ads all three picked. Squares are in no real order.',
  f: 'Isolation Forest splits the ads up at random. The ones that end up alone quickly are odd.',
  d: 'DBSCAN groups ads that sit close together. The ones left without a group are odd.',
  l: 'Local Outlier Factor compares each ad with its 20 closest. The ones far away are odd.',
}

// the same shuffle every time, so the squares don't jump around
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

// fewer across on a phone so each ad stays big enough to see
function useCols() {
  const small = '(max-width: 560px)'
  const [is, setIs] = useState(() => window.matchMedia(small).matches)
  useEffect(() => {
    const m = window.matchMedia(small)
    const f = () => setIs(m.matches)
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [])
  return is ? 43 : 66
}

export default function Field() {
  const [on, setOn] = useState('fdl')
  const ads = useMemo(page, [])
  const cols = useCols()
  const hit = (by) => [...on].every((c) => by.includes(c))
  const cells = (want) => ads.reduce((d, by, i) => (hit(by) === want ? d + `M${(i % cols) * 10 + 1.6} ${Math.floor(i / cols) * 10}h4.8q1.6 0 1.6 1.6v4.8q0 1.6-1.6 1.6h-4.8q-1.6 0-1.6-1.6v-4.8q0-1.6 1.6-1.6z` : d), '')
  const Model = ({ id, children }) => <button type="button" className="say" data-ruido="select" data-ruido-emphasis="normal" aria-pressed={on === id} onClick={() => setOn(id)}>{children}</button>
  return (
    <>
      <p>Three models looked for ads that didn’t fit with the rest. <Model id="f">Isolation Forest</Model> picked 296, <Model id="d">DBSCAN</Model> picked 461 and <Model id="l">Local Outlier Factor</Model> picked 211. <Model id="fdl">All three</Model> agreed on 52.</p>
      <figure className="panel field">
        <svg viewBox={`0 0 ${cols * 10 - 2} ${Math.ceil(ads.length / cols) * 10 - 2}`} role="img" aria-label="2,102 small squares, one for each ad, with the picked ones lit">
          <path className="quiet" d={cells(false)} />
          <path className="lit" d={cells(true)} />
        </svg>
        <figcaption>{how[on]}</figcaption>
      </figure>
    </>
  )
}
