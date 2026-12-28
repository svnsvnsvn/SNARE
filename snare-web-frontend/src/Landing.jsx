import BigSpider from './components/BigSpider'
import Field from './Field'
import Config from './config/config'

const signs = [
  ['Rent that is too low', 'It compares the price with real ads I saved.'],
  ['Nobody can meet you', 'Out of the country, working overseas or can’t show you the inside.'],
  ['Money before a viewing', 'A deposit to hold the place or keys that come in the mail.'],
  ['Payments you can’t get back', 'Wires, gift cards, crypto and apps like Zelle.'],
  ['Hurry', 'Act now, today only, other people are asking.'],
  ['No address', 'If there’s no street in the ad it tells you to ask for one.'],
]

// one square for each ad i labeled
const Row = ({ all, bad, name }) => (
  <div>
    <dt>{name}</dt>
    <dd><span className="squares" aria-hidden="true">{Array.from({ length: all }, (_, i) => <i key={i} className={i < bad ? 'bad' : undefined} />)}</span>{bad} of {all} looked like scams</dd>
  </div>
)

export default function Landing({ light }) {
  return (
    <>
      <section className="hero">
        <div>
          <h1>Is this rental ad a scam?</h1>
          <p>Paste an ad. SNARE marks the parts that sound like a scam and tells you why.</p>
          <a className="go" href="#check" data-ruido="open" data-ruido-emphasis="normal">Check an ad</a>
        </div>
        <BigSpider light={light} />
      </section>
      <div className="story">
        <section>
          <h2>What it looks for</h2>
          <dl className="signs">{signs.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>
        </section>
        <section>
          <h2>The 5,692 ads</h2>
          <div>
            <p>SNARE began as a hackathon project. I saved rental ads from Craigslist across 281 cities and went looking for the ones that didn’t fit in.</p>
            <Field />
            <p>The 190 sat 82 km from the center of their city on average. The ads no model picked sat 6 km away. The odd ones weren’t cheaper though. They asked $3,002 on average and the unpicked ones asked $1,629.</p>
          </div>
        </section>
        <section>
          <h2>How I tested it</h2>
          <div>
            <p>Odd isn’t the same as fake. So I labeled 59 ads by hand without knowing which ones the models had picked. The models did a little better than picking at random. The better clue was wording that showed up in more than one ad.</p>
            <dl className="test">
              <Row name="Reused wording" all={15} bad={10} />
              <Row name="Its own wording" all={43} bad={10} />
            </dl>
            <p>I couldn’t call one of them. It’s a small test so it points somewhere but it doesn’t prove anything.</p>
          </div>
        </section>
        <section>
          <h2>Where your ad goes</h2>
          <div>
            <p>The words you paste are checked in your browser with written rules. They come from my saved ads and the <a href="https://consumer.ftc.gov/articles/rental-listing-scams">FTC’s guide to rental scams</a>.</p>
            {Config.hasServer
              ? <p>If the SNARE server is running the ad goes there too so the models can score it. A link always goes to the server. It opens the page for you and keeps a copy of the listing.</p>
              : <p>Your ad never leaves this page. The three models need a server and it isn’t online, so what you see here is only the rules.</p>}
          </div>
        </section>
      </div>
      <footer>
        <p>Made by Ann Ubaka. The ad in the picture is made up.</p>
      </footer>
    </>
  )
}
