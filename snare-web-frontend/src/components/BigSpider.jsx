import Ad from './Ad'
import Web from './Web'
import { checkAd, readAd, verdict } from '../checks'
import headNight from '../art/head-night.webp'
import headDay from '../art/head-day.webp'
import pawsNight from '../art/paws-night.webp'
import pawsDay from '../art/paws-day.webp'

// made up, like the other samples. short so it can be big
const ad = readAd(`Lovely 2 bedroom house near the beach
$650
I am out of the country for work so I cannot show you the inside. Send the deposit and I will mail you the keys.`)
const off = checkAd(ad)
const call = verdict(off)
const says = (o) => ad[o.part].slice(o.start, o.end)
const reasons = off.filter((o) => ['away', 'keys'].includes(o.id))

// she's caught something. the ad under her is the real checker's answer
export default function BigSpider({ light }) {
  return (
    <div className="caught">
      <Web />
      <img className="head" src={light ? headDay : headNight} alt={`A round fuzzy spider peeking over a made up rental ad for $650. Threads mark ${off.filter((o) => o.start != null).map(says).join(', ')}. SNARE says: ${call.say}`} width="1640" height="600" />
      <svg className="beads" viewBox="0 0 820 300" aria-hidden="true">
        <radialGradient id="bead" cx=".36" cy=".3" r=".8"><stop offset="0" stopColor="#6d6d78" /><stop offset=".22" stopColor="#26262b" /><stop offset="1" stopColor="#060607" /></radialGradient>
        <g className="big-eyes"><circle cx="362" cy="186" r="19" fill="url(#bead)" /><circle cx="458" cy="186" r="19" fill="url(#bead)" /></g>
      </svg>
      <div className="caught-ad" aria-hidden="true" inert="">
        <Ad ad={ad} off={off} bare onPick={() => {}} point={() => ({})} />
        <div className="found">
          <strong>{call.say}</strong>
          <dl>{reasons.map((o) => <div key={o.id}><dt>{says(o)}</dt><dd>{o.why.match(/^[^.]+\./)[0]}</dd></div>)}</dl>
        </div>
      </div>
      <img className="paws" src={light ? pawsDay : pawsNight} alt="" width="1640" height="220" />
    </div>
  )
}
