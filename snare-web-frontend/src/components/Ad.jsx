import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import Spider from './Spider'

// a calm, slightly slanted hand-drawn ellipse around the price
function priceEllipse({ x, y, w, h }) {
  const cx = x + w / 2
  const cy = y + h / 2 + 1
  const rx = w / 2 + Math.max(14, w * 0.08)
  const ry = h / 2 + Math.max(12, h * 0.17)
  const tilt = -0.045
  const cos = Math.cos(tilt), sin = Math.sin(tilt)
  const n = 44
  const pts = []
  for (let i = 0; i <= n; i++) {
    const t = i / n
    // start near the right edge where the spider's thread meets it, wrap just once
    const a = -0.18 + t * 1.06 * Math.PI * 2
    const drift = 1 + 0.028 * (t - 0.5)
    const lx = Math.cos(a) * rx * drift
    const ly = Math.sin(a) * ry * (1 - 0.025 * Math.sin(a))
    pts.push([cx + lx * cos - ly * sin, cy + lx * sin + ly * cos])
  }
  const f = (v) => v.toFixed(1)
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`
  for (let i = 1; i < n; i++) {
    const [a, b] = [pts[i], pts[i + 1]]
    d += `Q${f(a[0])} ${f(a[1])} ${f((a[0] + b[0]) / 2)} ${f((a[1] + b[1]) / 2)}`
  }
  return { d, anchorX: pts[0][0], anchorY: pts[0][1] }
}

// a single bowed silk line tucked under a flagged phrase (no pill box)
function phraseLine({ x, y, w, h }, seed) {
  const x0 = x - 1
  const x1 = x + w + 1
  const base = y + h + 2.5
  const bow = 1.6 + ((seed % 3) * 0.6)
  const mx = (x0 + x1) / 2
  const f = (v) => v.toFixed(1)
  return `M${f(x0)} ${f(base)}Q${f(mx)} ${f(base + bow)} ${f(x1)} ${f(base - 0.4)}`
}

// split text into individually trackable words so shared words can fly between sample ads
function MorphText({ text, counts }) {
  const parts = text.split(/(\s+)/)
  return parts.map((chunk, i) => {
    if (/^\s+$/.test(chunk) || !chunk) return chunk
    const keyBase = chunk.toLowerCase().replace(/[^a-z0-9]/g, '')
    if (!keyBase) return chunk
    const n = counts.get(keyBase) || 0
    counts.set(keyBase, n + 1)
    return <span key={i} className="morph-word" data-mkey={`${keyBase}#${n}`}>{chunk}</span>
  })
}

function Words({ text, part, off, active, onPick, point, counts }) {
  const here = off.filter((o) => o.part === part && o.start != null).sort((a, b) => a.start - b.start)
  const out = []
  let at = 0
  for (const o of here) {
    out.push(<MorphText key={`pre-${o.id}`} text={text.slice(at, o.start)} counts={counts} />)
    // a comma or full stop stays on the same line as the words before it
    const stop = text.slice(o.end).match(/^[.,;:!?]*/)[0]
    out.push(
      <span key={o.id} className="keep">
        <button type="button" className="tied" data-tie={o.id} aria-pressed={active === o.id} onClick={() => onPick(o.id)} {...point(o.id)}>
          <MorphText text={text.slice(o.start, o.end)} counts={counts} />
        </button>{stop}
      </span>,
    )
    at = o.end + stop.length
  }
  out.push(<MorphText key="tail" text={text.slice(at)} counts={counts} />)
  return out
}

// settled means it's already been looked at, so nothing moves
// bare leaves the little spider out
export default function Ad({ ad, off, active, settled, bare, prevWords, onPick, point }) {
  const box = useRef(null)
  const [shape, setShape] = useState({ loops: [], lead: null, home: null, w: 0, h: 0 })
  const wordCounts = new Map()

  const measure = useCallback(() => {
    const el = box.current
    if (!el) return
    const b = el.getBoundingClientRect()
    const rel = (r) => ({ x: r.left - b.left - el.clientLeft, y: r.top - b.top - el.clientTop, w: r.width, h: r.height })
    const loops = off.flatMap((o, i) => {
      const node = el.querySelector(`[data-tie="${o.id}"]`)
      if (!node) return []
      const r = rel(node.getBoundingClientRect())
      const big = o.part === 'price'
      if (big) {
        const { d, anchorX, anchorY } = priceEllipse(r)
        return [{ id: o.id, big: true, d, r, anchorX, anchorY }]
      }
      return [{ id: o.id, big: false, d: phraseLine(r, i), r }]
    })
    const p = rel(el.querySelector('.price').getBoundingClientRect())
    const w = el.clientWidth
    const right = p.x + p.w
    const home = { x: w - Math.max(46, Math.min(w * 0.17, w - right - 52)), y: p.y + p.h * 0.62 }
    const priceLoop = loops.find((l) => l.big)
    let lead = null
    if (priceLoop) {
      const startX = home.x - 28
      const endX = priceLoop.anchorX
      if (startX - endX > 14) {
        const sy = home.y + 1
        const ey = priceLoop.anchorY
        const mx = (startX + endX) / 2
        lead = `M${startX.toFixed(1)} ${sy.toFixed(1)}C${mx.toFixed(1)} ${(sy + 12).toFixed(1)} ${mx.toFixed(1)} ${(ey + 4).toFixed(1)} ${endX.toFixed(1)} ${ey.toFixed(1)}`
      }
    }
    setShape({ loops, lead, w, h: el.clientHeight, home })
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

  useLayoutEffect(() => {
    const el = box.current
    if (el && prevWords && prevWords.size > 0 && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.querySelectorAll('[data-mkey]').forEach((node) => {
        const before = prevWords.get(node.dataset.mkey)
        const now = node.getBoundingClientRect()
        if (before) {
          const dx = before.left - now.left
          const dy = before.top - now.top
          if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
            node.animate(
              [
                { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`, opacity: 0.72 },
                { transform: 'translate(0px, 0px)', opacity: 1 },
              ],
              { duration: 480, easing: 'cubic-bezier(.22, 1, .36, 1)' },
            )
          }
        } else {
          node.animate(
            [{ opacity: 0 }, { opacity: 1 }],
            { duration: 320, easing: 'ease-out', delay: 60, fill: 'backwards' },
          )
        }
      })
    }
  }, [prevWords])

  const priceTie = off.find((o) => o.part === 'price')
  const price = ad.price ? '$' + ad.price.toLocaleString('en-US') : 'No price'
  return (
    <article className="ad" ref={box}>
      <p className="price-row">
        {priceTie
          ? <button type="button" className="price" data-tie="price" aria-pressed={active === 'price'} onClick={() => onPick('price')} {...point('price')}>{price}</button>
          : <span className="price">{price}</span>}
      </p>
      {ad.title && <h3><Words text={ad.title} part="title" {...{ off, active, onPick, point }} counts={wordCounts} /></h3>}
      <div className="words"><Words text={ad.body} part="body" {...{ off, active, onPick, point }} counts={wordCounts} /></div>
      {shape.home && (
        <svg className={settled ? 'thread' : 'thread fresh'} aria-hidden="true" width={shape.w} height={shape.h}>
          {shape.lead && !bare && (
            <path d={shape.lead} pathLength="1" className={'lead' + (active && active !== 'price' ? ' rest' : '')} />
          )}
          {shape.loops.map((l, i) => (
            <path key={l.id} d={l.d} pathLength="1" style={{ '--i': i }} className={(l.big ? 'loop big' : 'loop') + (active && active !== l.id ? ' rest' : '')} />
          ))}
          {!bare && (
            <svg width={shape.w} height={shape.h}>
              <g className="lower">
                <path className="hang" d={`M${shape.home.x} 0V${shape.home.y - 14}`} />
                <g transform={`translate(${shape.home.x} ${shape.home.y})`}><Spider asleep={!off.length} /></g>
              </g>
            </svg>
          )}
        </svg>
      )}
    </article>
  )
}
