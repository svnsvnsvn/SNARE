"""
SNARE Feature Engineering Pipeline
=================================

Transforms raw apartment listing dictionaries into the 23 engineered features
expected by the trained anomaly detection models in ml/.
"""

import json
import logging
import os
from typing import Any, Dict, List

import joblib
import numpy as np
import pandas as pd

logger = logging.getLogger(__name__)


def _is_blank_text(df: pd.DataFrame, col: str) -> pd.Series:
    """Return a boolean Series that is True where col is missing or blank text."""
    if col not in df.columns:
        return pd.Series(True, index=df.index)
    series = df[col]
    return series.isna() | series.astype(str).str.strip().eq("")


def _is_missing_number(df: pd.DataFrame, col: str) -> pd.Series:
    """Return a boolean Series that is True where col is missing or non-numeric."""
    if col not in df.columns:
        return pd.Series(True, index=df.index)
    return pd.to_numeric(df[col], errors="coerce").isna()


def normalize_description(text: Any) -> str:
    """Normalize description text for duplicate matching (strip CL QR boilerplate)."""
    cleaned = str(text or "").strip().lower()
    if cleaned.startswith("qr code link to this post"):
        cleaned = cleaned[len("qr code link to this post"):].strip()
    return " ".join(cleaned.split())[:120]


def normalize_title(text: Any) -> str:
    """Normalize listing title for duplicate matching."""
    return " ".join(str(text or "").strip().lower().split())


class SNAREFeaturePipeline:
    """Transforms raw listing dicts into the 23 features used by SNARE models."""

    def __init__(self, models_dir: str = "ml/", load_scaler: bool = True):
        self.models_dir = models_dir
        self.scaler = None
        self.feature_config = None
        self.city_centers = None
        self.scam_words = None
        self.desc_dup_counts: Dict[str, int] = {}
        self.name_dup_counts: Dict[str, int] = {}
        self.load_artifacts(load_scaler=load_scaler)

    def load_artifacts(self, load_scaler: bool = True) -> None:
        """Load saved scaler, feature list, city centers, scam words, and dup counts."""
        try:
            if load_scaler:
                scaler_path = os.path.join(self.models_dir, "feature_scaler.pkl")
                self.scaler = joblib.load(scaler_path)

            with open(os.path.join(self.models_dir, "feature_config.json"), "r") as f:
                self.feature_config = json.load(f)

            with open(os.path.join(self.models_dir, "city_centers.json"), "r") as f:
                city_centers_data = json.load(f)
                if "latitude" in city_centers_data and "longitude" in city_centers_data:
                    lats = city_centers_data["latitude"]
                    lons = city_centers_data["longitude"]
                    self.city_centers = {
                        city: {"latitude": lats[city], "longitude": lons[city]}
                        for city in lats
                        if city in lons
                    }
                else:
                    self.city_centers = city_centers_data

            with open(os.path.join(self.models_dir, "scam_words.json"), "r") as f:
                scam_config = json.load(f)
                self.scam_words = scam_config["scam_words"]

            dup_path = os.path.join(self.models_dir, "dup_counts.json")
            if os.path.exists(dup_path):
                with open(dup_path, "r") as f:
                    dup_data = json.load(f)
                self.desc_dup_counts = dup_data.get("desc_dup_counts", {})
                self.name_dup_counts = dup_data.get("name_dup_counts", {})

            logger.info("Feature pipeline artifacts loaded from %s", self.models_dir)
        except Exception as exc:
            raise RuntimeError(f"Failed to load feature pipeline artifacts: {exc}") from exc

    def transform_listing(self, listing_data: Dict[str, Any]) -> pd.DataFrame:
        """Transform a single raw listing dict into a 1-row feature DataFrame."""
        df = pd.DataFrame([listing_data])

        df = self._engineer_temporal_features(df)
        df = self._engineer_linguistic_features(df)
        df = self._engineer_geographic_features(df)
        df = self._engineer_pricing_features(df)
        df = self._engineer_metadata_features(df)
        df = self._engineer_duplicate_features(df)

        feature_cols = self.feature_config["features"]
        df_features = df.reindex(columns=feature_cols).copy()
        df_features = self._handle_missing_values(df_features)
        return df_features

    def _engineer_temporal_features(self, df: pd.DataFrame) -> pd.DataFrame:
        """Extract posting hour and night-posting indicator safely."""
        df = df.copy()
        if "time_posted" in df.columns:
            parsed_time = pd.to_datetime(df["time_posted"], utc=True, errors="coerce")
        else:
            parsed_time = pd.Series([pd.Timestamp.now(tz="UTC")] * len(df), index=df.index)

        df["time_posted"] = parsed_time
        df["post_hour"] = parsed_time.dt.hour.fillna(12).astype(int)
        df["posted_at_night"] = df["post_hour"].between(0, 5)
        return df

    def _engineer_linguistic_features(self, df: pd.DataFrame) -> pd.DataFrame:
        """Extract text length, contact info, emphasis, and scam phrase counts."""
        df = df.copy()
        desc = (
            df["description"].fillna("").astype(str)
            if "description" in df.columns
            else pd.Series("", index=df.index)
        )
        df["description"] = desc
        df["description_length"] = desc.str.len()
        df["has_contact_info"] = desc.str.contains(
            r"\d{3}[-.\s]?\d{3}[-.\s]?\d{4}", regex=True, case=False
        )
        df["num_exclamations"] = desc.str.count(r"!+")
        df["num_all_caps"] = desc.str.findall(r"\b[A-Z]{2,}\b").str.len()

        desc_clean = desc.str.lower().str.strip()
        scam_hits = []
        for word in self.scam_words:
            col_name = f"has_{word.replace(' ', '_')}"
            hit = desc_clean.str.contains(word, regex=False, case=False)
            df[col_name] = hit
            scam_hits.append(hit)

        df["num_scam_phrases"] = sum(scam_hits) if scam_hits else 0
        df["scam_phrase_density"] = df["num_scam_phrases"] / np.maximum(
            df["description_length"], 1
        )
        return df

    def _engineer_geographic_features(self, df: pd.DataFrame) -> pd.DataFrame:
        """Calculate distance from known city center and cluster placeholders."""
        df = df.copy()
        if "latitude" not in df.columns:
            df["latitude"] = np.nan
        if "longitude" not in df.columns:
            df["longitude"] = np.nan
        if "city" not in df.columns:
            df["city"] = "Unknown"

        df["distance_from_city_center"] = df.apply(self._calculate_city_distance, axis=1)
        # Single-listing inference cannot cluster against itself; keep defaults explicit.
        df["location_cluster"] = 0
        df["location_is_noise"] = False
        return df

    def _calculate_city_distance(self, row: pd.Series) -> float:
        """Calculate haversine distance in km to the city's center, or NaN if unknown."""
        try:
            lat, lon = row["latitude"], row["longitude"]
            city = row["city"]
            if pd.isna(lat) or pd.isna(lon) or city not in self.city_centers:
                return np.nan
            center = self.city_centers[city]
            return self._haversine_distance(
                float(lat), float(lon), float(center["latitude"]), float(center["longitude"])
            )
        except Exception:
            return np.nan

    @staticmethod
    def _haversine_distance(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
        """Haversine distance between two coordinates in kilometers."""
        radius_km = 6371.0
        lat1, lon1, lat2, lon2 = map(np.radians, [lat1, lon1, lat2, lon2])
        dlat = lat2 - lat1
        dlon = lon2 - lon1
        a = np.sin(dlat / 2) ** 2 + np.cos(lat1) * np.cos(lat2) * np.sin(dlon / 2) ** 2
        c = 2 * np.arctan2(np.sqrt(a), np.sqrt(1 - a))
        return float(radius_km * c)

    def _engineer_pricing_features(self, df: pd.DataFrame) -> pd.DataFrame:
        """Calculate price per square foot and bedroom-to-bathroom ratio."""
        df = df.copy()
        price = (
            pd.to_numeric(df["price"], errors="coerce")
            if "price" in df.columns
            else pd.Series(np.nan, index=df.index)
        )
        sqft = (
            pd.to_numeric(df["square_footage"], errors="coerce")
            if "square_footage" in df.columns
            else pd.Series(np.nan, index=df.index)
        )
        df["price"] = price
        df["square_footage"] = sqft

        price_per_sqft = (price / sqft.replace(0, np.nan)).replace([np.inf, -np.inf], np.nan)
        df["price_per_sqft"] = price_per_sqft
        df["price_per_sqft_missing"] = price_per_sqft.isna()

        bedrooms = (
            pd.to_numeric(df["bedrooms"], errors="coerce").fillna(0)
            if "bedrooms" in df.columns
            else pd.Series(0, index=df.index)
        )
        bathrooms = (
            pd.to_numeric(df["bathrooms"], errors="coerce").fillna(1)
            if "bathrooms" in df.columns
            else pd.Series(1, index=df.index)
        )
        df["bedrooms"] = bedrooms
        df["bathrooms"] = bathrooms
        df["bed_bath_ratio"] = bedrooms / bathrooms.replace(0, np.nan)
        return df

    def _engineer_metadata_features(self, df: pd.DataFrame) -> pd.DataFrame:
        """Compute missing-field indicator flags safely for missing columns."""
        df = df.copy()
        df["address_missing"] = _is_blank_text(df, "address")
        df["city_missing"] = _is_blank_text(df, "city")
        df["state_missing"] = _is_blank_text(df, "state")
        df["postal_code_missing"] = _is_blank_text(df, "postal_code")
        df["square_footage_missing"] = _is_missing_number(df, "square_footage")
        return df

    def _engineer_duplicate_features(self, df: pd.DataFrame) -> pd.DataFrame:
        """Look up real description/title reuse counts from saved dup_counts.json."""
        df = df.copy()
        names = df["listing_name"] if "listing_name" in df.columns else pd.Series("", index=df.index)
        descs = df["description"] if "description" in df.columns else pd.Series("", index=df.index)

        df["name_dup_count"] = [
            max(1, int(self.name_dup_counts.get(normalize_title(val), 1)))
            if normalize_title(val)
            else 1
            for val in names
        ]
        df["desc_dup_count"] = [
            max(1, int(self.desc_dup_counts.get(normalize_description(val), 1)))
            if normalize_description(val)
            else 1
            for val in descs
        ]
        df["price_std_in_desc"] = 0
        df["sqft_std_in_desc"] = 0
        df["desc_mismatch_flag"] = False
        df["desc_grouped"] = df["desc_dup_count"] > 1
        return df

    def _handle_missing_values(self, df: pd.DataFrame) -> pd.DataFrame:
        """Fill missing numeric and boolean values with explicit defaults."""
        df = df.copy()
        numeric_defaults = {
            "price": 1649.0,  # median rent from the 2,102 saved Florida ads
            "latitude": 27.7663,
            "longitude": -82.6404,
            "bedrooms": 1,
            "bathrooms": 1,
            "square_footage": 800,
            "post_hour": 12,
            "name_dup_count": 1,
            "num_exclamations": 0,
            "num_all_caps": 0,
            "price_per_sqft": 2.0,
            "location_cluster": 0,
            "desc_dup_count": 1,
            "description_length": 100,
            "num_scam_phrases": 0,
            "scam_phrase_density": 0.0,
            "distance_from_city_center": 10.0,
            "bed_bath_ratio": 1.0,
        }
        for col, default_val in numeric_defaults.items():
            if col in df.columns:
                df[col] = pd.to_numeric(df[col], errors="coerce").fillna(default_val)

        boolean_cols = [
            col
            for col in df.columns
            if col.endswith("_missing")
            or col.startswith("posted_at_")
            or col.startswith("has_")
            or col.endswith("_flag")
            or col.endswith("_grouped")
            or col.endswith("_noise")
        ]
        for col in boolean_cols:
            if col in df.columns:
                df[col] = df[col].fillna(False).astype(bool)

        return df

    def get_feature_names(self) -> List[str]:
        """Return the ordered list of feature names expected by the models."""
        return list(self.feature_config["features"])

    def transform_and_scale(self, listing_data: Dict[str, Any]) -> np.ndarray:
        """Transform a listing dict and scale its features for model input."""
        df_features = self.transform_listing(listing_data)
        return self.scaler.transform(df_features)
