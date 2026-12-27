// Reads the words of a rental ad and finds the parts that look off.
// The numbers come from the 2,102 Florida ads in notebooks/snare.ipynb.
// The money and viewing checks follow the FTC's advice: consumer.ftc.gov/articles/rental-listing-scams

export const market = { ads: 2102, low: 400, quarter: 1349, middle: 1649 }

const money = (n) => '$' + Number(n).toLocaleString('en-US')

// weight 3 is a reason to stop, 2 is a reason to ask, 1 is only worth knowing
const words = [
  { id: 'untraceable', weight: 3, find: /\b(western union|moneygram|wire transfer|gift cards?|bitcoin|crypto(?:currency)?)\b/i,
    title: 'Wants money you can’t get back', why: 'Wires, gift cards and crypto work like cash. A landlord who takes only these is a scam.' },
  { id: 'app', weight: 2, find: /\b(zelle|cash ?app|venmo|apple pay|paypal)\b/i,
    title: 'Paid through an app', why: 'These payments are hard to reverse. Pay by credit card once you’ve signed.' },
  { id: 'unseen', weight: 3, find: /\b(?:can ?not|can['’]t|unable to|not able to|won['’]t be able to) (?:show(?: you)?(?: the (?:inside|house|unit|place))?|meet(?: you)?|let you (?:see|in))|\bsight unseen\b/i,
    title: 'You can’t see inside', why: 'Someone who doesn’t have the place can’t open the door. Don’t pay for a home nobody has shown you.' },
  { id: 'away', weight: 3, find: /\bout of (?:the )?(?:country|state|town)\b|\boverseas\b|\bmissionary\b|\b(?:working|living) abroad\b/i,
    title: 'The owner is away', why: 'A common excuse for never meeting. Ask for a local agent and look the company up yourself.' },
  { id: 'keys', weight: 3, find: /\b(?:mail|ship|send|fedex)(?: you)? the keys\b|\bkeys (?:will be|are) (?:mailed|shipped|sent)\b/i,
    title: 'Keys by mail', why: 'You would be paying first and hoping the keys show up.' },
  { id: 'first', weight: 3, find: /\bdeposit (?:first|today|to hold)\b|\b(?:pay|send) (?:the |a |your )?deposit\b|\bto hold (?:it|the (?:house|unit|place|apartment))\b/i,
    title: 'Deposit before a lease', why: 'See the place and read the lease before any money moves.' },
  { id: 'identity', weight: 3, find: /\b(social security(?: number)?|ssn|bank account number)\b/i,
    title: 'Wants your identity', why: 'An ad has no reason to ask for this. It belongs on an application, after a viewing.' },
  { id: 'credit', weight: 2, find: /\bno (?:credit|background) checks?\b|\bno credit needed\b/i,
    title: 'No checks at all', why: 'Some real landlords skip these. Scammers do too, since they never plan to have you as a tenant.' },
  { id: 'rush', weight: 1, find: /\bact (?:now|fast)\b|\btoday only\b|\bwon['’]t last(?: long)?\b|\b(?:many|other) people (?:are )?(?:asking|interested|waiting)\b/i,
    title: 'Rushing you', why: 'Hurry is how people get talked out of a viewing.' },
]

const street = /\b\d{1,6} (?:[NSEW]\.? )?[\w.'’]+(?: [\w.'’]+){0,3} (?:st|street|ave|avenue|rd|road|dr|drive|blvd|boulevard|ln|lane|ct|court|way|pl|place|ter|terrace|cir|circle|pkwy|bend)\b/i
const amount = /\$ ?(\d{1,3}(?:,\d{3})+|\d{3,5})(?!\d)/

export function readAd(text) {
  const lines = text.replace(/\r/g, '').trim().split('\n').map((l) => l.trim())
  const found = text.match(amount)
  const price = found ? Number(found[1].replace(/,/g, '')) : null
  // the price gets its own big spot, so a line that is only the price doesn't need to show twice
  const rest = lines.filter((l) => !/^\$ ?[\d,]+(?: ?(?:a|per|\/) ?mo(?:nth)?\.?)?$/i.test(l))
  let title = rest.shift() || ''
  let body = rest.join('\n').replace(/\n{2,}/g, '\n').trim()
  if (title.length > 90) { body = [title, body].filter(Boolean).join('\n'); title = '' }
  const size = text.match(/([\d,]{3,6}) ?(?:sq\.? ?ft|square feet|sqft|ft2)/i)
  return { title, body, price, size: size ? Number(size[1].replace(/,/g, '')) : null, address: street.test(text) }
}

export function checkAd(ad) {
  const off = []
  const { price, size } = ad
  if (price && price < 800) {
    off.push({ id: 'price', weight: 2, part: 'price', title: price < market.low ? 'Cheaper than any ad we saved' : 'Far below normal rent',
      why: `Three out of four Florida ads we saved asked ${money(market.quarter)} or more.` })
  } else if (price && size && price / size < 0.5) {
    off.push({ id: 'price', weight: 2, part: 'price', title: 'Low for the size', why: `That is ${Math.round((price / size) * 100)} cents a square foot. The usual ad asked about $1.70.` })
  } else if (price > 8000) {
    off.push({ id: 'price', weight: 1, part: 'price', title: 'Above every ad we saved', why: 'The highest was $7,550. Check it isn’t a typo.' })
  }
  for (const { find, ...rule } of words) {
    for (const part of ['title', 'body']) {
      const hit = ad[part].match(find)
      if (hit) { off.push({ ...rule, part, start: hit.index, end: hit.index + hit[0].length }); break }
    }
  }
  const all = ad.title + '\n' + ad.body
  const shouts = (all.match(/!/g) || []).length
  if (shouts > 5) {
    const part = /!{2,}/.test(ad.title) ? 'title' : 'body'
    const hit = ad[part].match(/[\w’']+ ?!{2,}/) || ad.body.match(/[\w’']+ ?!/)
    off.push({ id: 'shouting', weight: 1, part: hit ? part : null, start: hit?.index, end: hit && hit.index + hit[0].length,
      title: `${shouts} exclamation marks`, why: 'The usual ad had one. Loud isn’t a scam but it’s worth a slower read.' })
  }
  if (!ad.address) off.push({ id: 'address', weight: 1, part: null, title: 'No street address', why: 'Ask for it. Then search it with the owner’s name to see if the photos belong to another listing.' })

  // two rules can land on the same words. keep the heavier one
  const kept = []
  for (const o of [...off].sort((a, b) => b.weight - a.weight)) {
    if (o.start != null && kept.some((k) => k.part === o.part && k.start < o.end && o.start < k.end)) continue
    kept.push(o)
  }
  const place = (o) => (o.part === 'price' ? 0 : o.part === 'title' ? 1e3 + o.start : o.part === 'body' ? 1e5 + o.start : 1e9)
  return kept.sort((a, b) => place(a) - place(b))
}

export function verdict(off) {
  if (off.some((o) => o.weight === 3)) return { say: 'Don’t send money', then: 'See it in person and meet who owns it first.' }
  if (off.some((o) => o.weight === 2) || off.length > 2) return { say: 'Ask more questions', then: 'It could be fine. Get answers before you pay.' }
  if (off.length) return { say: 'Mostly ordinary', then: 'Still see it before you pay.' }
  return { say: 'Nothing caught', then: 'A careful scam can look like this too. Still see it before you pay.' }
}

// what the server sends back for a link, turned into the same plain words you'd paste
export function fromServer({ name, scraped_data: d = {} }) {
  const facts = [d.bedrooms && `${d.bedrooms} bed`, d.bathrooms && `${d.bathrooms} bath`, d.square_footage && `${d.square_footage} sq ft`].filter(Boolean).join(', ')
  return [d.listing_name || name, d.price && `$${Math.round(d.price)}`, facts, [d.address, d.city, d.state].filter((x) => x && x !== 'Unknown').join(', '), d.description].filter(Boolean).join('\n')
}
