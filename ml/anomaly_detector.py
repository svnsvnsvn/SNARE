"""
SNARE Anomaly Detection Service
==============================

Scores apartment listings using the trained models stored in ml/.

Key design principles:
- Transform features once per listing.
- Never let a model that cannot run on a single unseen listing cast a fake vote.
- Keep rule-based overrides separate and explicit from ML predictions.
"""

import json
import logging
import os
from datetime import datetime
from typing import Any, Dict, List, Optional

import joblib
import numpy as np
import pandas as pd

from ml.feature_pipeline import SNAREFeaturePipeline

logger = logging.getLogger(__name__)


class SNAREAnomalyDetector:
    """Scores rental listings using available trained anomaly detection models."""

    def __init__(self, models_dir: Optional[str] = None):
        if models_dir is None:
            v2_dir = "ml/artifacts_v2/"
            models_dir = v2_dir if os.path.isdir(v2_dir) else "ml/"
        self.models_dir = models_dir
        self.feature_pipeline = SNAREFeaturePipeline(models_dir)

        self.isolation_forest = None
        self.lof_model = None
        self.dbscan_params: Optional[Dict[str, Any]] = None
        self.dbscan_core_samples: Optional[np.ndarray] = None
        self.dbscan_core_labels: Optional[np.ndarray] = None
        self.model_metadata: Dict[str, Any] = {}

        self.load_models()

    def load_models(self) -> None:
        """Load trained models and metadata from models_dir."""
        try:
            iso_path = os.path.join(self.models_dir, "isolation_forest_model.pkl")
            self.isolation_forest = joblib.load(iso_path)

            lof_path = os.path.join(self.models_dir, "lof_model.pkl")
            self.lof_model = joblib.load(lof_path)

            with open(os.path.join(self.models_dir, "dbscan_params.json"), "r") as f:
                self.dbscan_params = json.load(f)

            core_x_path = os.path.join(self.models_dir, "dbscan_core_samples.npy")
            core_y_path = os.path.join(self.models_dir, "dbscan_core_labels.npy")
            if os.path.exists(core_x_path) and os.path.exists(core_y_path):
                self.dbscan_core_samples = np.load(core_x_path)
                self.dbscan_core_labels = np.load(core_y_path)

            with open(os.path.join(self.models_dir, "model_summary.json"), "r") as f:
                self.model_metadata = json.load(f)

            logger.info("Anomaly detection models loaded from %s", self.models_dir)
        except Exception as exc:
            raise RuntimeError(f"Failed to load anomaly detection models: {exc}") from exc

    def detect_anomaly(self, listing_data: Dict[str, Any]) -> Dict[str, Any]:
        """Score a single listing dict and return model predictions + analysis."""
        try:
            # Transform once and reuse both unscaled DataFrame and scaled array.
            df_features = self.feature_pipeline.transform_listing(listing_data)
            X_scaled = self.feature_pipeline.scaler.transform(df_features)

            iso_result = self._predict_isolation_forest(df_features)
            dbscan_result = self._predict_dbscan(X_scaled)
            lof_result = self._predict_lof(X_scaled)

            ensemble_result = self._ensemble_scoring(
                iso_result, dbscan_result, lof_result, df_features
            )

            return {
                "is_suspicious": ensemble_result["is_anomaly"],
                "confidence_score": ensemble_result["confidence"],
                "anomaly_score": ensemble_result["overall_score"],
                "model_predictions": {
                    "isolation_forest": iso_result,
                    "dbscan": dbscan_result,
                    "lof": lof_result,
                },
                "feature_analysis": self._analyze_features(df_features, ensemble_result),
                "processing_info": {
                    "timestamp": datetime.now().isoformat(),
                    "models_active": ensemble_result["active_models"],
                    "models_total": 3,
                    "feature_count": len(self.feature_pipeline.get_feature_names()),
                },
            }
        except Exception as exc:
            logger.exception("Anomaly detection failed")
            return {
                "is_suspicious": False,
                "confidence_score": 0.0,
                "anomaly_score": 0.0,
                "error": f"Detection failed: {exc}",
                "processing_info": {
                    "timestamp": datetime.now().isoformat(),
                    "status": "error",
                },
            }

    def _predict_isolation_forest(self, df_features: pd.DataFrame) -> Dict[str, Any]:
        """Run Isolation Forest on the unscaled 1-row feature DataFrame."""
        try:
            X_row = df_features.iloc[:1]
            prediction = int(self.isolation_forest.predict(X_row)[0])
            score = float(self.isolation_forest.decision_function(X_row)[0])
            return {
                "available": True,
                "prediction": prediction,
                "score": score,
                "is_anomaly": prediction == -1,
            }
        except Exception as exc:
            logger.warning("Isolation Forest prediction failed: %s", exc)
            return {
                "available": False,
                "prediction": None,
                "score": None,
                "is_anomaly": None,
                "error": str(exc),
            }

    def _predict_dbscan(self, X_scaled: np.ndarray) -> Dict[str, Any]:
        """
        Assign an unseen listing to the nearest saved DBSCAN core sample.
        If the closest core sample is within eps, reuse its cluster label;
        otherwise the point is noise (anomaly). Falls back to available=False
        when legacy artifacts don't include core samples.
        """
        if (
            self.dbscan_core_samples is None
            or self.dbscan_core_labels is None
            or self.dbscan_params is None
            or len(self.dbscan_core_samples) == 0
        ):
            return {
                "available": False,
                "cluster": None,
                "is_noise": None,
                "is_anomaly": None,
                "note": "DBSCAN requires saved core samples to classify a single unseen listing",
            }
        try:
            eps = float(self.dbscan_params["eps"])
            distances = np.linalg.norm(self.dbscan_core_samples - X_scaled[0], axis=1)
            nearest_idx = int(np.argmin(distances))
            nearest_dist = float(distances[nearest_idx])
            if nearest_dist <= eps:
                cluster = int(self.dbscan_core_labels[nearest_idx])
                is_noise = False
            else:
                cluster = -1
                is_noise = True
            return {
                "available": True,
                "cluster": cluster,
                "distance_to_core": round(nearest_dist, 4),
                "is_noise": is_noise,
                "is_anomaly": is_noise,
            }
        except Exception as exc:
            logger.warning("DBSCAN lookup failed: %s", exc)
            return {
                "available": False,
                "cluster": None,
                "is_noise": None,
                "is_anomaly": None,
                "error": str(exc),
            }

    def _predict_lof(self, X_scaled: np.ndarray) -> Dict[str, Any]:
        """Run LOF only if the saved model was trained with novelty=True."""
        if self.lof_model is None or not getattr(self.lof_model, "novelty", False):
            return {
                "available": False,
                "prediction": None,
                "score": None,
                "is_anomaly": None,
                "note": "Loaded LOF model was trained with novelty=False and cannot score unseen listings",
            }
        try:
            prediction = int(self.lof_model.predict(X_scaled)[0])
            score = float(self.lof_model.decision_function(X_scaled)[0])
            return {
                "available": True,
                "prediction": prediction,
                "score": score,
                "is_anomaly": prediction == -1,
            }
        except Exception as exc:
            logger.warning("LOF prediction failed: %s", exc)
            return {
                "available": False,
                "prediction": None,
                "score": None,
                "is_anomaly": None,
                "error": str(exc),
            }

    def _rule_override(self, df_features: Optional[pd.DataFrame]) -> Optional[str]:
        """Return an explicit reason string when an extreme price rule triggers."""
        if df_features is None or df_features.empty:
            return None

        features = df_features.iloc[0]
        price = float(features.get("price", 0) or 0)
        price_per_sqft = float(features.get("price_per_sqft", 0) or 0)
        sqft = float(features.get("square_footage", 0) or 0)

        if 0 < price < 800:
            return f"Suspiciously low price: ${price:,.0f}"
        if 0 < price_per_sqft < 0.50:
            return f"Suspiciously low price per sqft: ${price_per_sqft:.2f}"
        if price > 8000 and sqft > 0 and (price / sqft) > 40:
            return f"Extremely high price per sqft: ${price / sqft:.2f}"
        return None

    def _ensemble_scoring(
        self,
        iso_result: Dict[str, Any],
        dbscan_result: Dict[str, Any],
        lof_result: Dict[str, Any],
        df_features: Optional[pd.DataFrame] = None,
    ) -> Dict[str, Any]:
        """Combine predictions from active models only, keeping rule overrides explicit."""
        results_by_name = {
            "isolation_forest": iso_result,
            "dbscan": dbscan_result,
            "lof": lof_result,
        }
        active_models: List[str] = [
            name for name, res in results_by_name.items() if res.get("available")
        ]
        votes = [
            bool(results_by_name[name]["is_anomaly"])
            for name in active_models
            if results_by_name[name].get("is_anomaly") is not None
        ]

        total_models = len(results_by_name)
        active_count = len(votes)
        anomaly_votes = sum(votes)

        if active_count == 0:
            is_anomaly = False
            confidence = 0.0
        else:
            is_anomaly = anomaly_votes > active_count / 2
            agreement = max(anomaly_votes, active_count - anomaly_votes) / active_count
            coverage = active_count / total_models
            confidence = round(agreement * coverage, 2)

        iso_score = iso_result.get("score")
        overall_score = float(max(0.0, -iso_score)) if isinstance(iso_score, (int, float)) else 0.0

        override_reason = self._rule_override(df_features)
        result: Dict[str, Any] = {
            "is_anomaly": bool(is_anomaly or override_reason),
            "confidence": float(confidence),
            "overall_score": overall_score,
            "anomaly_votes": anomaly_votes,
            "active_models": active_models,
            "total_models": total_models,
        }
        if override_reason:
            result["business_logic_override"] = True
            result["override_reason"] = override_reason

        return result

    def _analyze_features(
        self, df_features: pd.DataFrame, ensemble_result: Dict[str, Any]
    ) -> Dict[str, Any]:
        """Summarize key feature values and notable indicators for display."""
        try:
            features = df_features.iloc[0]
            suspicious_indicators: List[str] = []

            if features.get("price_per_sqft", 0) < 0.5:
                suspicious_indicators.append("Very low price per square foot")
            elif features.get("price_per_sqft", 0) > 10:
                suspicious_indicators.append("Very high price per square foot")

            if features.get("distance_from_city_center", 0) > 30:
                suspicious_indicators.append("Far from city center")

            if features.get("num_scam_phrases", 0) > 2:
                suspicious_indicators.append("Multiple scam phrases detected")

            if features.get("num_exclamations", 0) > 5:
                suspicious_indicators.append("Excessive exclamation marks")

            desc_dups = int(features.get("desc_dup_count", 1) or 1)
            if desc_dups > 1:
                suspicious_indicators.append(f"Description seen {desc_dups} times in saved ads")

            if ensemble_result.get("override_reason"):
                suspicious_indicators.append(ensemble_result["override_reason"])

            return {
                "suspicious_indicators": suspicious_indicators,
                "key_features": {
                    "price": float(features.get("price", 0)),
                    "price_per_sqft": float(features.get("price_per_sqft", 0)),
                    "distance_from_city": float(features.get("distance_from_city_center", 0)),
                    "scam_phrases": int(features.get("num_scam_phrases", 0)),
                    "description_length": int(features.get("description_length", 0)),
                    "desc_dup_count": desc_dups,
                },
            }
        except Exception as exc:
            return {
                "suspicious_indicators": [],
                "key_features": {},
                "error": str(exc),
            }

    def get_model_info(self) -> Dict[str, Any]:
        """Return information about loaded models and which can score unseen ads."""
        return {
            "models_loaded": {
                "isolation_forest": self.isolation_forest is not None,
                "lof": self.lof_model is not None,
                "dbscan_params": self.dbscan_params is not None,
            },
            "models_scoring_enabled": {
                "isolation_forest": self.isolation_forest is not None,
                "lof": bool(self.lof_model is not None and getattr(self.lof_model, "novelty", False)),
                "dbscan": bool(self.dbscan_core_samples is not None and len(self.dbscan_core_samples) > 0),
            },
            "training_info": self.model_metadata.get("dataset_info", {}),
            "model_performance": self.model_metadata.get("ensemble_results", {}),
            "feature_count": len(self.feature_pipeline.get_feature_names()),
        }
