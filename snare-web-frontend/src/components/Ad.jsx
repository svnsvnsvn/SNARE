import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import Spider from './Spider'

// a loop of thread, a bit more than once around, that never closes quite where it started
function loop({ x, y, w, h }, seed, big) {
  const padX = big ? w * 0.06 + 8 : 7
  const padY = big ? h * 0.13 : 5
  const cx = x + w / 2, cy = y + h / 2
  const rx = w / 2 + padX, ry = h / 2 + padY
  const wide = Math.min(1, 2 / (2 + w / h / 3))
  const sq = (v) => Math.sign(v) * Math.abs(v) ** (big ? 0.8 : 0.45 + wide * 0.3)
  const turns = 1.13, n = 40
  const pts = []
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = -0.5 + t * turns * Math.PI * 2
    const slip = 1 + (big ? 0.05 : 0.07) * (t - 0.5) + 0.012 * Math.sin(a * 2 + seed)
    const px = cx + sq(Math.cos(a)) * rx * (big ? slip : 1 + (slip - 1) * 0.4)
    const py = cy + sq(Math.sin(a)) * ry * slip * (big ? 1 : 1 + 0.12 * (t - 0.5))
    pts.push([px, py])
  }
  // curve through the middles so the thread has no corners
  const f = (v) => v.toFixed(1)
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`
  for (let i = 1; i < n; i++) {
    const [a, b] = [pts[i], pts[i + 1]]
    d += `Q${f(a[0])} ${f(a[1])} ${f((a[0] + b[0]) / 2)} ${f((a[1] + b[1]) / 2)}`
  }
  return d
}

function Words({ text, part, off, active, onPick, point }) {
  const here = off.filter((o) => o.part === part && o.start != null).sort((a, b) => a.start - b.start)
  const out = []
  let at = 0
  for (const o of here) {
    out.push(text.slice(at, o.start))
    // a comma or full stop stays on the same line as the words before it
    const stop = text.slice(o.end).match(/^[.,;:!?]*/)[0]
    out.push(
      <span key={o.id} className="keep">
        <button type="button" className="tied" data-tie={o.id} aria-pressed={active === o.id} onClick={() => onPick(o.id)} {...point(o.id)}>
          {text.slice(o.start, o.end)}
        </button>{stop}
      </span>,
    )
    at = o.end + stop.length
  }
  out.push(text.slice(at))
  return out
}

// settled means it's already been looked at, so nothing moves
export default function Ad({ ad, off, active, settled, onPick, point }) {
  const box = useRef(null)
  const [shape, setShape] = useState({ loops: [], home: null, w: 0, h: 0 })

  const measure = useCallback(() => {
    const el = box.current
    if (!el) return
    const b = el.getBoundingClientRect()
    const rel = (r) => ({ x: r.left - b.left - el.clientLeft, y: r.top - b.top - el.clientTop, w: r.width, h: r.height })
    const loops = off.flatMap((o, i) => {
      const node = el.querySelector(`[data-tie="${o.id}"]`)
      if (!node) return []
      const r = rel(node.getBoundingClientRect())
      return [{ id: o.id, big: o.part === 'price', d: loop(r, i * 1.7, o.part === 'price'), r }]
    })
    const p = rel(el.querySelector('.price').getBoundingClientRect())
    const w = el.clientWidth
    const right = p.x + p.w
    setShape({ loops, w, h: el.clientHeight, home: { x: w - Math.max(46, Math.min(w * 0.17, w - right - 52)), y: p.y + p.h * 0.62 } })
  }, [off])

  useLayoutEffect(() => {
    measure()
    const seen = new ResizeObserver(measure)
    seen.observe(box.current)
    document.fonts?.ready.then(measure)
    document.fonts?.addEventListener('loadingdone', measure)
    window.addEventListener('resize', measure)
    return () => {
      seen.disconnect()
      document.fonts?.removeEventListener('loadingdone', measure)
      window.removeEventListener('resize', measure)
    }
  }, [measure])

  const priceTie = off.find((o) => o.part === 'price')
  const price = ad.price ? '$' + ad.price.toLocaleString('en-US') : 'No price'
  return (
    <article className="ad" ref={box}>
      <p className="price-row">
        {priceTie
          ? <button type="button" className="price" data-tie="price" aria-pressed={active === 'price'} onClick={() => onPick('price')} {...point('price')}>{price}</button>
          : <span className="price">{price}</span>}
      </p>
      {ad.title && <h3><Words text={ad.title} part="title" {...{ off, active, onPick, point }} /></h3>}
      <div className="words"><Words text={ad.body} part="body" {...{ off, active, onPick, point }} /></div>
      {shape.home && (
        <svg className={settled ? 'thread' : 'thread fresh'} aria-hidden="true" width={shape.w} height={shape.h}>
          {shape.loops.map((l, i) => (
            <path key={l.id} d={l.d} pathLength="1" style={{ '--i': i }} className={(l.big ? 'loop big' : 'loop') + (active && active !== l.id ? ' rest' : '')} />
          ))}
          <svg width={shape.w} height={shape.h}>
            <g className="lower">
              <path className="hang" d={`M${shape.home.x} 0V${shape.home.y - 14}`} />
              <g transform={`translate(${shape.home.x} ${shape.home.y})`}><Spider asleep={!off.length} /></g>
            </g>
          </svg>
        </svg>
      )}
    </article>
  )
}
