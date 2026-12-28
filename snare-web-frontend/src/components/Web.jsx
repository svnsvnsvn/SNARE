// a garden spider's web. the spokes aren't even and the silk between them sags, like a real one
const SPOKES = 31
const TURNS = 30
const HUB = [600, 560]

let s = 23
const rnd = () => { s = (s * 48271) % 2147483647; return s / 2147483647 }
const spokes = Array.from({ length: SPOKES }, (_, i) => ({
  a: ((i + (rnd() - 0.5) * 0.45) / SPOKES) * Math.PI * 2,
  reach: 760 + rnd() * 260,
}))
const f = (n) => n.toFixed(1)
const at = ({ a }, r) => [HUB[0] + Math.cos(a) * r, HUB[1] + Math.sin(a) * r * 0.94]

const lines = spokes.map((p) => { const [x, y] = at(p, p.reach * 1.5); return `M${HUB.join(' ')}L${f(x)} ${f(y)}` }).join('')
let spiral = ''
for (let t = 0; t < TURNS; t++) {
  for (let i = 0; i < SPOKES; i++) {
    const one = spokes[i]
    const two = spokes[(i + 1) % SPOKES]
    const r1 = 60 + (t + i / SPOKES) * 27 + (rnd() - 0.5) * 5
    const r2 = 60 + (t + (i + 1) / SPOKES) * 27
    if (r1 > one.reach || r2 > two.reach || rnd() < 0.012) continue
    const [x1, y1] = at(one, r1)
    const [x2, y2] = at(two, r2)
    // pulled toward the middle, and a little down
    const k = 0.965 - rnd() * 0.012
    const mx = HUB[0] + ((x1 + x2) / 2 - HUB[0]) * k
    const my = HUB[1] + ((y1 + y2) / 2 - HUB[1]) * k + 2.5
    spiral += `M${f(x1)} ${f(y1)}Q${f(mx)} ${f(my)} ${f(x2)} ${f(y2)}`
  }
}

export default function Web() {
  return (
    <svg className="web" viewBox="0 0 1200 1120" aria-hidden="true">
      <path className="spokes" d={lines} />
      <path className="spiral" d={spiral} />
    </svg>
  )
}
