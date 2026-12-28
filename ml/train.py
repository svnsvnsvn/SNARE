"""
Train all three SNARE anomaly detection models cleanly on the current
scikit-learn version, using the exact same feature pipeline used at inference.

Saves artifacts to ml/artifacts_v2/ so existing files in ml/ and data/ are
never overwritten or modified.

Usage:
    .venv/bin/python -m ml.train
"""

import json
import os
import sqlite3
from collections import Counter
from datetime import datetime
from typing import Any, Dict, List

import joblib
import numpy as np
import pandas as pd
import sklearn
from sklearn.cluster import DBSCAN
from sklearn.ensemble import IsolationForest
from sklearn.neighbors import LocalOutlierFactor
from sklearn.preprocessing import StandardScaler

from ml.feature_pipeline import (
    SNAREFeaturePipeline,
    normalize_description,
    normalize_title,
)


DB_PATH = "data/listings.db"
BASE_CONFIG_DIR = "ml"
OUTPUT_DIR = "ml/artifacts_v2"


def load_listings_readonly(db_path: str = DB_PATH) -> List[Dict[str, Any]]:
    """Read listings from SQLite in read-only mode."""
    conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
    conn.row_factory = sqlite3.Row
    try:
        rows = conn.execute("SELECT * FROM listings WHERE price IS NOT NULL").fetchall()
        return [dict(row) for row in rows]
    finally:
        conn.close()


def build_city_centers(listings: List[Dict[str, Any]], base_path: str) -> Dict[str, Dict[str, float]]:
    """
    Compute robust (median) city centers from scraped listings for any city with
    at least 3 valid coordinate rows, keeping existing entries from base_path.
    """
    centers: Dict[str, Dict[str, float]] = {}
    if os.path.exists(base_path):
        with open(base_path, "r") as f:
            raw = json.load(f)
        if "latitude" in raw and "longitude" in raw:
            for city, lat in raw["latitude"].items():
                if city in raw["longitude"]:
                    centers[city] = {"latitude": float(lat), "longitude": float(raw["longitude"][city])}
        else:
            for city, coords in raw.items():
                if isinstance(coords, dict) and "latitude" in coords and "longitude" in coords:
                    centers[city] = {
                        "latitude": float(coords["latitude"]),
                        "longitude": float(coords["longitude"]),
                    }

    df = pd.DataFrame(listings)
    if not {"city", "latitude", "longitude"}.issubset(df.columns):
        return centers

    df = df[["city", "latitude", "longitude"]].copy()
    df["latitude"] = pd.to_numeric(df["latitude"], errors="coerce")
    df["longitude"] = pd.to_numeric(df["longitude"], errors="coerce")
    df["city"] = df["city"].astype(str).str.strip()
    df = df.dropna(subset=["latitude", "longitude"])
    df = df[(df["city"] != "") & (df["city"].str.lower() != "none")]

    for city, group in df.groupby("city"):
        if len(group) >= 3:
            centers[city] = {
                "latitude": round(float(group["latitude"].median()), 6),
                "longitude": round(float(group["longitude"].median()), 6),
            }
    return centers


def main() -> None:
    os.makedirs(OUTPUT_DIR, exist_ok=True)

    print(f"Loading listings from {DB_PATH} (read-only)...")
    listings = load_listings_readonly()
    print(f"Loaded {len(listings)} listings with prices.")

    # Compute fresh median city centers so newly scraped cities are covered.
    city_centers = build_city_centers(
        listings, os.path.join(BASE_CONFIG_DIR, "city_centers.json")
    )
    print(f"City centers available: {len(city_centers)}")

    # Build duplicate-count lookup tables from all saved listings
    desc_counts = Counter(
        normalize_description(r.get("description"))
        for r in listings
        if normalize_description(r.get("description"))
    )
    name_counts = Counter(
        normalize_title(r.get("listing_name"))
        for r in listings
        if normalize_title(r.get("listing_name"))
    )
    # Only store keys seen more than once to keep dup_counts.json small & fast
    desc_dup_counts = {k: v for k, v in desc_counts.items() if v > 1}
    name_dup_counts = {k: v for k, v in name_counts.items() if v > 1}
    print(f"Repeated descriptions: {len(desc_dup_counts)} | Repeated titles: {len(name_dup_counts)}")

    # Reuse config files from ml/ without requiring an existing scaler pickle.
    pipeline = SNAREFeaturePipeline(models_dir=BASE_CONFIG_DIR, load_scaler=False)
    pipeline.city_centers = city_centers
    pipeline.desc_dup_counts = desc_dup_counts
    pipeline.name_dup_counts = name_dup_counts

    df_features = pd.concat(
        [pipeline.transform_listing(row) for row in listings],
        ignore_index=True,
    )
    feature_cols = pipeline.get_feature_names()
    print(f"Engineered feature matrix: {df_features.shape}")

    # 1. Fit scaler
    scaler = StandardScaler()
    X_scaled = scaler.fit_transform(df_features)

    # 2. Fit Isolation Forest (inductive)
    iso_forest = IsolationForest(
        n_estimators=200,
        contamination=0.14,
        random_state=42,
    )
    iso_preds = iso_forest.fit_predict(df_features)
    iso_anomalies = int((iso_preds == -1).sum())

    # 3. Local Outlier Factor:
    #    - Use novelty=False (fit_predict) for exact in-sample training counts.
    #    - Save a separate novelty=True model strictly for scoring unseen ads.
    lof_train = LocalOutlierFactor(
        n_neighbors=20,
        contamination=0.10,
        novelty=False,
    )
    lof_preds = lof_train.fit_predict(X_scaled)
    lof_anomalies = int((lof_preds == -1).sum())

    lof_infer = LocalOutlierFactor(
        n_neighbors=20,
        contamination=0.10,
        novelty=True,
    )
    lof_infer.fit(X_scaled)

    # 4. Fit DBSCAN and persist core samples for nearest-core inference
    dbscan_eps = 2.5
    dbscan_min_samples = 10
    dbscan = DBSCAN(eps=dbscan_eps, min_samples=dbscan_min_samples)
    db_labels = dbscan.fit_predict(X_scaled)
    core_indices = dbscan.core_sample_indices_
    core_samples = X_scaled[core_indices]
    core_labels = db_labels[core_indices]
    db_anomalies = int((db_labels == -1).sum())

    # Save artifacts to ml/artifacts_v2/
    joblib.dump(scaler, os.path.join(OUTPUT_DIR, "feature_scaler.pkl"))
    joblib.dump(iso_forest, os.path.join(OUTPUT_DIR, "isolation_forest_model.pkl"))
    joblib.dump(lof_infer, os.path.join(OUTPUT_DIR, "lof_model.pkl"))
    np.save(os.path.join(OUTPUT_DIR, "dbscan_core_samples.npy"), core_samples)
    np.save(os.path.join(OUTPUT_DIR, "dbscan_core_labels.npy"), core_labels)

    with open(os.path.join(OUTPUT_DIR, "city_centers.json"), "w") as f:
        json.dump(city_centers, f, indent=2, sort_keys=True)

    with open(os.path.join(OUTPUT_DIR, "dup_counts.json"), "w") as f:
        json.dump(
            {
                "desc_dup_counts": desc_dup_counts,
                "name_dup_counts": name_dup_counts,
            },
            f,
        )

    for cfg_name in ("feature_config.json", "scam_words.json"):
        with open(os.path.join(BASE_CONFIG_DIR, cfg_name), "r") as src:
            with open(os.path.join(OUTPUT_DIR, cfg_name), "w") as dst:
                dst.write(src.read())

    dbscan_params = {
        "eps": dbscan_eps,
        "min_samples": dbscan_min_samples,
        "training_date": datetime.now().isoformat(),
        "training_samples": len(listings),
        "clusters_found": int(len(set(db_labels)) - (1 if -1 in db_labels else 0)),
        "core_samples_saved": int(len(core_indices)),
        "noise_points": db_anomalies,
        "noise_rate": f"{(db_anomalies / len(listings)) * 100:.2f}%",
    }
    with open(os.path.join(OUTPUT_DIR, "dbscan_params.json"), "w") as f:
        json.dump(dbscan_params, f, indent=2)

    all_three = int(((iso_preds == -1) & (db_labels == -1) & (lof_preds == -1)).sum())
    any_model = int(((iso_preds == -1) | (db_labels == -1) | (lof_preds == -1)).sum())
    summary = {
        "training_completed": datetime.now().isoformat(),
        "sklearn_version": sklearn.__version__,
        "dataset_info": {
            "total_samples": len(listings),
            "features_count": len(feature_cols),
            "cities_with_centers": len(city_centers),
            "data_source": "data/listings.db (read-only)",
        },
        "models": {
            "isolation_forest": {
                "anomalies_detected": iso_anomalies,
                "anomaly_rate": f"{(iso_anomalies / len(listings)) * 100:.2f}%",
            },
            "dbscan": {
                "anomalies_detected": db_anomalies,
                "anomaly_rate": f"{(db_anomalies / len(listings)) * 100:.2f}%",
                "core_samples_saved": int(len(core_indices)),
            },
            "lof": {
                "novelty_for_inference": True,
                "in_sample_method": "fit_predict (novelty=False)",
                "anomalies_detected": lof_anomalies,
                "anomaly_rate": f"{(lof_anomalies / len(listings)) * 100:.2f}%",
            },
        },
        "ensemble_results": {
            "any_model_anomalies": any_model,
            "all_models_consensus": all_three,
            "consensus_rate": f"{(all_three / len(listings)) * 100:.2f}%",
        },
    }
    with open(os.path.join(OUTPUT_DIR, "model_summary.json"), "w") as f:
        json.dump(summary, f, indent=2)

    print(f"\nSaved fresh artifacts to {OUTPUT_DIR}/ (scikit-learn {sklearn.__version__})")
    print(f"  Isolation Forest flagged: {iso_anomalies}/{len(listings)}")
    print(f"  DBSCAN noise points:      {db_anomalies}/{len(listings)} ({len(core_indices)} core samples saved)")
    print(f"  LOF (in-sample) flags:    {lof_anomalies}/{len(listings)}")
    print(f"  All 3 agreed on:          {all_three}/{len(listings)}")


if __name__ == "__main__":
    main()
