# SNARE

[Try it here](https://snare-bay.vercel.app). It only uses the written rules there since the models need a server.

Paste a rental ad or a listing link. SNARE marks the parts that look off and tells you why.

<p align="center">
  <img src="snare-web-frontend/public/main-interface.png" alt="SNARE's front page. A round fuzzy spider in a web peeks over a made up rental ad for $650 with her toes on its edge. Threads mark phrases like out of the country and mail you the keys." width="100%" />
</p>

The sample ads on the page are made up so nobody's real listing sits on the site.

## What it does

- **Marks warning signs** right inside the ad. A spider hangs beside the price and ties a thread around suspicious rent and phrases from the FTC's rental scam guide.
- **Checks three models** when the FastAPI server is running: Isolation Forest, DBSCAN and Local Outlier Factor.
- **Flags reused wording** by checking whether the description appeared more than once in the 5,692 saved ads.
- **Falls back cleanly** when the server is off. Pasted text still runs through the written rules in your browser and nothing is saved.
- **Shows the 5,692 saved ads** as a grid of small squares so you can see where the three models agree and where they split.

## How it works

1. You pick a sample ad, paste your own text or drop in a link from Craigslist, Zillow or Apartments.com.
2. Links go to the FastAPI backend, which checks the host against an allowlist and scrapes the listing details.
3. The backend turns the listing into 23 features using the same `SNAREFeaturePipeline` used at training time, including median city center distance and description reuse counts.
4. All three models score the listing on the fly:
   - **Isolation Forest** splits features at random to find points that stand alone quickly.
   - **DBSCAN** measures distance to saved core samples (`eps=2.5`, `min_samples=10`). Points outside every core neighborhood count as noise.
   - **Local Outlier Factor** compares the listing to its 20 nearest neighbors using a `novelty=True` model saved for unseen ads.
5. In the browser, written rules check rent, missing street addresses, excessive exclamation marks and known scam phrasing.

| Part | Built with |
|---|---|
| Frontend | React 18, Vite, plain CSS |
| Interaction sound | `@anaarsonist/ruido` |
| API | FastAPI, Pydantic v2, Uvicorn |
| Models | scikit-learn, pandas, numpy, joblib |
| Storage | SQLite (kept local in `data/`) |
| Scraping | requests, BeautifulSoup, Selenium |
| Tests | pytest |

## What the blind test showed

Odd is not the same as fake. I saved 5,692 Craigslist rental ads across 281 cities and shuffled flagged ads with random unpicked ads, hiding which was which, then labeled 59 of them by hand (`20` scam-like, `38` fine, `1` can't tell).

- The first ensemble (without duplicate counts) flagged **30.0%** scam-like (`9/30`), slightly below the random unpicked baseline of **37.9%** (`11/29`). It was mostly catching expensive, far-out listings.
- Comparing the labels showed reused descriptions (`55.0%` vs `13.2%`), missing street addresses (`40.0%` vs `15.8%`) and missing square footage (`35.0%` vs `13.2%`) mattered far more than high rent.
- Turning real `desc_dup_count` and `name_dup_count` lookup on raised the three-model agreement rate on those labels to **39.1%** (`9/23`) vs **31.4%** (`11/35`) unflagged.
- On the same 58 clear labels, checking `desc_dup_count > 1` alone hit **66.7%** (`10/15`) vs **23.3%** (`10/43`).

That sample is small and stratified from the first run, so treat it as a direction rather than a final score.

## Run it

Raw scraped data (`data/listings.db`) and trained model binaries (`ml/artifacts_v2/`) stay out of Git.

### Backend

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

If you have your own `data/listings.db`, train all three models into `ml/artifacts_v2/` (this reads the database read-only and leaves any older files in `ml/` alone):

```bash
.venv/bin/python -m ml.train
```

Run the tests and start the API:

```bash
.venv/bin/python -m pytest -v
.venv/bin/python run_server.py
```

The API runs at [http://127.0.0.1:8000](http://127.0.0.1:8000) with docs at [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs).

### Frontend

```bash
cd snare-web-frontend
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Without the backend running, pasting ad text still works in the browser. Link checks need the backend. A hosted build only talks to a backend if you set `VITE_API_BASE_URL`.

## Where things are

```text
app/models/          Pydantic request and response models
app/routes/          FastAPI endpoints (/check_listing, /check_manual_listing, /model_info)
app/scrapers/        URL routing and listing parsers
spiders/             Craigslist, Zillow and Apartments.com spiders
ml/feature_pipeline.py  shared 23-feature engineering for training and inference
ml/anomaly_detector.py  ensemble scoring, DBSCAN core-sample lookup and rule checks
ml/train.py          retrains all three models into ml/artifacts_v2/
ml/label_eval.py     local blind labeling tool for evaluating flagged vs random ads
tests/               pytest suite for validation, features and scoring
snare-web-frontend/  React app with the front page and the checker
```
