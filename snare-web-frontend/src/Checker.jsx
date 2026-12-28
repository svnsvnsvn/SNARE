import { useEffect, useMemo, useRef, useState } from 'react'
import { play, start } from '@anaarsonist/ruido'
import Ad from './components/Ad'
import apiService from './services/apiService'
import Config from './config/config'
import { checkAd, fromServer, readAd, verdict } from './checks'
import { samples } from './samples'

const hint = Config.hasServer ? 'The ad’s words or its link' : 'The words from the ad'
const isLink = (s) => /^https?:\/\/\S+$/i.test(s.trim())
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export default function Checker() {
  const [text, setText] = useState(samples[0].text)
  const [which, setWhich] = useState(samples[0].id)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [oops, setOops] = useState('')
  const [active, setActive] = useState(null)
  const [peek, setPeek] = useState(null)
  const [settled, setSettled] = useState(false)
  const [prevWords, setPrevWords] = useState(null)
  const [modelNote, setModelNote] = useState('')
  const area = useRef(null)
  const panel = useRef(null)
  const writing = which === 'write'

  const ad = useMemo(() => readAd(text), [text])
  const off = useMemo(() => checkAd(ad), [ad])
  const call = verdict(off)

  // ask the FastAPI server for active model scores when viewing an ad
  useEffect(() => {
    if (writing || !Config.hasServer) return undefined
    let cancelled = false
    setModelNote('Checking with the model server.')
    const payload = {
      listing_name: ad.title || 'Rental ad',
      price: ad.price ?? 0,
      description: ad.body || '',
      ...(ad.size ? { square_footage: ad.size } : {}),
    }
    apiService.checkManualListing(payload)
      .then((res) => {
        if (cancelled) return
        const preds = res?.model_predictions || {}
        const labels = { isolation_forest: 'Isolation Forest', dbscan: 'DBSCAN', lof: 'Local Outlier Factor' }
        const active = Object.entries(preds).filter(([, v]) => v && v.available)
        if (!active.length) {
          setModelNote('No ML models are active right now. Showing written rules only.')
          return
        }
        const summary = active.map(([k, v]) => `${labels[k] || k} marked it ${v.is_anomaly ? 'odd' : 'ordinary'}`).join(', ')
        const total = Object.keys(preds).length || 3
        const dupCount = res?.analysis?.key_features?.desc_dup_count || 1
        const dupNote = dupCount > 1 ? ` This wording appeared ${dupCount} times in the saved ads.` : ''
        setModelNote(`${summary}. ${active.length} of ${total} models active.${dupNote}`)
      })
      .catch(() => {
        if (!cancelled) setModelNote('Model server isn’t running. Showing written rules only.')
      })
    return () => { cancelled = true }
  }, [ad, writing])

  const snapshotWords = () => {
    const el = panel.current
    if (!el || calm()) return null
    const map = new Map()
    el.querySelectorAll('[data-mkey]').forEach((node) => {
      const r = node.getBoundingClientRect()
      map.set(node.dataset.mkey, { left: r.left, top: r.top })
    })
    return map
  }

  const soundFor = (words) => {
    const found = checkAd(readAd(words))
    if (found.some((o) => o.weight === 3)) play('warning', { emphasis: 'normal' })
    else if (!found.length) play('success', { emphasis: 'normal' })
    else play('open', { emphasis: 'normal' })
  }

  const show = (words, id) => {
    const isSampleSwap = id !== 'mine' && !writing
    setPrevWords(isSampleSwap ? snapshotWords() : null)
    setText(words)
    setSettled(id !== 'mine')
    setWhich(id)
    setActive(null)
    setPeek(null)
    setOops('')
    if (id === 'mine') soundFor(words)
    else play('select', { emphasis: 'normal' })
  }
  const write = () => {
    setWhich('write')
    setOops('')
    play('open', { emphasis: 'normal' })
    setTimeout(() => area.current?.focus())
  }

  const check = async (e) => {
    e?.preventDefault()
    if (!draft.trim()) { setOops('Paste the ad first.'); play('error', { emphasis: 'normal' }); return }
    if (!isLink(draft)) {
      if (draft.trim().length < 30) { setOops('That’s too short to check. Paste the whole ad.'); play('error', { emphasis: 'normal' }); return }
      show(draft, 'mine')
      return
    }
    if (!Config.hasServer) { setOops('Links don’t work here yet. Copy the words from the ad and paste them instead.'); play('error', { emphasis: 'normal' }); return }
    setBusy(true)
    setOops('')
    const loading = start('loading', { emphasis: 'normal' })
    try {
      show(fromServer(await apiService.checkListing(draft.trim())), 'mine')
    } catch {
      setOops('Couldn’t open that link. Copy the words from the ad and paste them here instead.')
      play('error', { emphasis: 'normal' })
    } finally {
      loading.release()
      setBusy(false)
    }
  }

  // pasting a whole ad checks it right away
  const paste = (e) => {
    const words = e.clipboardData.getData('text').slice(0, 6000)
    if (draft || isLink(words) || words.trim().length < 30) return
    e.preventDefault()
    setDraft(words)
    show(words, 'mine')
  }

  const pick = (id, from) => {
    play('tap', { emphasis: 'normal' })
    setActive((was) => (was === id ? null : id))
    // the reasons sit under the ad, so bring the other half back if it's off screen
    const to = from === 'why' ? panel.current?.querySelector(`[data-tie="${id}"]`) : document.getElementById(`why-${id}`)
    const r = to?.getBoundingClientRect()
    if (r && (r.top < 70 || r.bottom > window.innerHeight - 20)) to.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' })
  }

  // pointing at a reason quiets every loop but its own
  const point = (id) => ({ onPointerEnter: (e) => e.pointerType === 'mouse' && setPeek(id), onPointerLeave: () => setPeek(null) })
  const lit = peek || active

  const Choice = ({ id, children, onClick }) => (
    <button type="button" className="say" aria-pressed={which === id} onClick={onClick}>{children}</button>
  )
  const [cheap, plain, loud] = samples.map((s) => <Choice key={s.id} id={s.id} onClick={() => show(s.text, s.id)}>{s.name}</Choice>)

  return (
    <>
      <p>Try a made up ad that’s {cheap}, {plain} or {loud}. You can also <Choice id="write" onClick={write}>{which === 'mine' ? 'paste another' : 'paste your own'}</Choice>.</p>
      <div className="panel checker-panel" ref={panel}>
        {writing ? (
          <form className="write" onSubmit={check}>
            <textarea ref={area} data-ruido="type" data-ruido-emphasis="normal" aria-label={hint} aria-describedby="oops" placeholder={hint} value={draft} disabled={busy} onPaste={paste} onChange={(e) => setDraft(e.target.value.slice(0, 6000))} />
            <div><p id="oops" role="alert">{oops}</p><button type="submit" disabled={busy}>{busy ? 'Opening' : 'Check it'}</button></div>
          </form>
        ) : <Ad key={text} {...{ ad, off, point, settled, prevWords }} active={lit} onPick={(id) => pick(id, 'ad')} />}
      </div>
      {!writing && (
        <section key={which} className="reasons" aria-live="polite">
          <p className="call"><strong>{call.say}</strong> {call.then}</p>
          <ul className="why">
            {off.map((o) => {
              const words = o.says || (o.part === 'price' ? '$' + ad.price.toLocaleString('en-US') : ad[o.part].slice(o.start, o.end))
              const inside = <><b>{words}</b><span>{o.why}</span></>
              return (
                <li key={o.id} id={`why-${o.id}`}>
                  {o.part ? <button type="button" className={lit === o.id ? 'lit' : undefined} aria-pressed={active === o.id} onClick={() => pick(o.id, 'why')} {...point(o.id)}>{inside}</button> : <div>{inside}</div>}
                </li>
              )
            })}
          </ul>
          {Config.hasServer && <p className="model-note">{modelNote}</p>}
        </section>
      )}
    </>
  )
}
