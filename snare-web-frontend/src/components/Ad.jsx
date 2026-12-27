import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import Spider from './Spider'

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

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

function Words({ text, part, off, active, onPick }) {
  const here = off.filter((o) => o.part === part && o.start != null).sort((a, b) => a.start - b.start)
  const out = []
  let at = 0
  for (const o of here) {
    out.push(text.slice(at, o.start))
    // a comma or full stop stays on the same line as the words before it
    const stop = text.slice(o.end).match(/^[.,;:!?]*/)[0]
    out.push(
      <span key={o.id} className="keep">
        <button type="button" className="tied" data-tie={o.id} aria-pressed={active === o.id} onClick={() => onPick(o.id)}>
          {text.slice(o.start, o.end)}
        </button>{stop}
      </span>,
    )
    at = o.end + stop.length
  }
  out.push(text.slice(at))
  return out
}

export default function Ad({ ad, off, active, onPick }) {
  const box = useRef(null)
  const spider = useRef(null)
  const line = useRef(null)
  const paths = useRef({})
  const first = useRef(true)
  const frame = useRef(0)
  const at = useRef(null)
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
    const k = Math.min(1.45, Math.max(0.95, w / 520))
    const right = p.x + p.w
    setShape({ loops, w, h: el.clientHeight, home: { x: Math.min(w - 34 * k, Math.max(right + (w - right) * 0.52, right + 40 * k)), y: p.y + p.h * 0.6, k } })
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

  // the spider's spot for each loop: big and hanging by the price, small and perched on the words
  const spot = useCallback((id) => {
    const l = shape.loops.find((o) => o.id === id)
    if (!l || l.big) return shape.home
    const k = 0.5
    return { x: Math.min(shape.w - 16, l.r.x + l.r.w + 8), y: l.r.y - 5, k }
  }, [shape])

  const put = useCallback((s, step = 0) => {
    if (!s) return
    at.current = s
    spider.current.setAttribute('transform', `translate(${s.x} ${s.y}) scale(${s.k}) rotate(${Math.sin(step) * 5})`)
    line.current.setAttribute('d', `M${s.x} -4V${s.y - 14 * s.k}`)
    line.current.style.opacity = s.k > 0.8 ? 1 : 0
  }, [])

  // tie everything once, then sit back down
  useEffect(() => {
    if (!shape.home) return
    cancelAnimationFrame(frame.current)
    if (!first.current || still() || !shape.loops.length) {
      if (first.current && !shape.loops.length) first.current = false
      if (first.current && still()) first.current = false
      put(spot(active))
      return
    }
    const jobs = shape.loops.map((l) => ({ el: paths.current[l.id], big: l.big, len: paths.current[l.id].getTotalLength() }))
    jobs.forEach(({ el, len }) => { el.style.strokeDasharray = `${len} ${len}`; el.style.strokeDashoffset = len })
    let i = 0, from = performance.now()
    const run = (now) => {
      const j = jobs[i]
      const t = Math.min(1, Math.max(0, now - from) / (j.big ? 520 : 230))
      const e = 1 - (1 - t) ** 2
      j.el.style.strokeDashoffset = j.len * (1 - e)
      const p = j.el.getPointAtLength(j.len * e)
      put({ x: p.x, y: p.y, k: j.big ? 0.9 : 0.5 }, now / 28)
      line.current.style.opacity = 0
      if (t === 1) { i++; from = now }
      if (i < jobs.length) { frame.current = requestAnimationFrame(run); return }
      jobs.forEach(({ el }) => { el.style.strokeDasharray = ''; el.style.strokeDashoffset = '' })
      first.current = false
      go(spot(active))
    }
    const go = (to) => {
      const a = at.current, start = performance.now()
      const walk = (now) => {
        const t = Math.min(1, (now - start) / 320), e = 1 - (1 - t) ** 3
        put({ x: a.x + (to.x - a.x) * e, y: a.y + (to.y - a.y) * e, k: a.k + (to.k - a.k) * e }, t < 1 ? now / 28 : 0)
        if (t < 1) frame.current = requestAnimationFrame(walk)
      }
      frame.current = requestAnimationFrame(walk)
    }
    frame.current = requestAnimationFrame(run)
    return () => {
      cancelAnimationFrame(frame.current)
      jobs.forEach(({ el }) => { el.style.strokeDasharray = ''; el.style.strokeDashoffset = '' })
    }
    // moving between notes is handled below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shape, put])

  useEffect(() => {
    if (first.current || !shape.home || !at.current) return
    const to = spot(active), a = at.current
    if (still()) { put(to); return }
    cancelAnimationFrame(frame.current)
    const start = performance.now()
    const walk = (now) => {
      const t = Math.min(1, (now - start) / 340), e = 1 - (1 - t) ** 3
      put({ x: a.x + (to.x - a.x) * e, y: a.y + (to.y - a.y) * e, k: a.k + (to.k - a.k) * e }, t < 1 ? now / 28 : 0)
      if (t < 1) frame.current = requestAnimationFrame(walk)
    }
    frame.current = requestAnimationFrame(walk)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active])

  const priceTie = off.find((o) => o.part === 'price')
  const price = ad.price ? '$' + ad.price.toLocaleString('en-US') : 'No price'
  const size = price.length > 4 ? 'price long' : 'price'
  return (
    <article className="ad" ref={box}>
      <p className="price-row">
        {priceTie
          ? <button type="button" className={size} data-tie="price" aria-pressed={active === 'price'} onClick={() => onPick('price')}>{price}</button>
          : <span className={size}>{price}</span>}
      </p>
      {ad.title && <h2><Words text={ad.title} part="title" {...{ off, active, onPick }} /></h2>}
      <div className="words"><Words text={ad.body} part="body" {...{ off, active, onPick }} /></div>
      <svg className="thread" aria-hidden="true" width={shape.w} height={shape.h}>
        <defs>
          <linearGradient id="silk" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={shape.w * 0.72} y2="260" spreadMethod="reflect">
            {['a', 'b', 'c', 'd'].map((c, i) => <stop key={c} offset={i / 3} style={{ stopColor: `var(--${c})` }} />)}
          </linearGradient>
          <linearGradient id="shell" x1="0.1" y1="0" x2="0.9" y2="1">
            {['d', 'c', 'b', 'a'].map((c, i) => <stop key={c} offset={i / 3} style={{ stopColor: `var(--${c})` }} />)}
          </linearGradient>
        </defs>
        <path ref={line} className="hang" />
        {shape.loops.map((l) => (
          <path key={l.id} ref={(el) => { paths.current[l.id] = el }} d={l.d} className={(l.big ? 'big ' : '') + (active && active !== l.id ? 'rest' : '')} />
        ))}
        <Spider ref={spider} asleep={!off.length} />
      </svg>
    </article>
  )
}
