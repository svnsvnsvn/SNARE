import { useMemo, useRef, useState } from 'react'
import Ad from '../components/Ad'
import apiService from '../services/apiService'
import { checkAd, fromServer, readAd, verdict } from '../checks'
import { samples } from '../samples'

const isLink = (s) => /^https?:\/\/\S+$/i.test(s.trim())

export default function Check() {
  const [text, setText] = useState(samples[0].text)
  const [which, setWhich] = useState(samples[0].id)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [oops, setOops] = useState('')
  const [active, setActive] = useState(null)
  const notes = useRef({})

  const ad = useMemo(() => readAd(text), [text])
  const off = useMemo(() => checkAd(ad), [ad])
  const call = verdict(off)

  const show = (words, id) => { setText(words); setWhich(id); setActive(null); setOops('') }

  const check = async (e) => {
    e?.preventDefault()
    if (!draft.trim()) { setOops('Paste the ad first.'); return }
    if (!isLink(draft) && draft.trim().length < 30) { setOops('That’s too short to check. Paste the whole ad.'); return }
    if (!isLink(draft)) { show(draft, 'mine'); return }
    setBusy(true)
    setOops('')
    try {
      show(fromServer(await apiService.checkListing(draft.trim())), 'mine')
    } catch {
      setOops('Couldn’t open that link. Copy the words from the ad and paste them here instead.')
    }
    setBusy(false)
  }

  // pasting a whole ad checks it right away
  const paste = (e) => {
    const words = e.clipboardData.getData('text')
    if (draft || isLink(words) || words.trim().length < 30) return
    e.preventDefault()
    setDraft(words.slice(0, 6000))
    show(words.slice(0, 6000), 'mine')
  }

  const pick = (id, from) => {
    setActive((was) => (was === id ? null : id))
    // on a phone the notes sit under the ad, so bring the other half into view
    if (window.matchMedia('(max-width: 899px)').matches) {
      const to = from === 'note' ? document.querySelector(`[data-tie="${id}"]`) : notes.current[id]
      to?.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    }
  }

  return (
    <main className="check">
      <div className="lead">
        <h1>Check a rental ad before you pay</h1>
        <form className="paste" onSubmit={check}>
          <textarea
            rows="1" wrap="off" aria-label="The ad’s words or its link" aria-describedby="oops" placeholder="Paste the ad or its link"
            value={draft} disabled={busy} onPaste={paste} onChange={(e) => setDraft(e.target.value.slice(0, 6000))}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) check(e) }}
          />
          <button className="go" type="submit" disabled={busy}>{busy ? 'Opening' : 'Check'}</button>
        </form>
        <div className="try">
          <span>Made up examples</span>
          <div className="picks" role="group" aria-label="Made up examples">
            {samples.map((x) => <button key={x.id} type="button" aria-pressed={which === x.id} onClick={() => { setDraft(''); show(x.text, x.id) }}>{x.name}</button>)}
          </div>
          <p id="oops" role="alert">{oops}</p>
        </div>
      </div>

      <Ad key={text} {...{ ad, off, active }} onPick={(id) => pick(id, 'ad')} />

      <section className="notes" aria-live="polite">
        <h2>{call.say}</h2>
        <p>{call.then}</p>
        <ul>
          {off.map((o) => (
            <li key={o.id} ref={(el) => { notes.current[o.id] = el }}>
              {o.part
                ? <button type="button" aria-pressed={active === o.id} onClick={() => pick(o.id, 'note')}><b>{o.title}</b><span>{o.why}</span></button>
                : <div><b>{o.title}</b><span>{o.why}</span></div>}
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}
