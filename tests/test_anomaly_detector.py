"""Tests for SNAREAnomalyDetector ensemble voting and rule overrides."""

import numpy as np
import pandas as pd
import pytest

from ml.anomaly_detector import SNAREAnomalyDetector


@pytest.fixture
def detector():
    # Construct without loading .pkl files to unit-test pure scoring logic.
    det = SNAREAnomalyDetector.__new__(SNAREAnomalyDetector)
    det.lof_model = None
    det.dbscan_core_samples = None
    det.dbscan_core_labels = None
    det.dbscan_params = None
    return det


@pytest.mark.parametrize(
    "iso,dbscan,lof,expected_anomaly,expected_conf",
    [
        # 0 active models
        ({"available": False, "is_anomaly": None}, {"available": False, "is_anomaly": None}, {"available": False, "is_anomaly": None}, False, 0.0),
        # 1 active model (agreement 1.0 * coverage 1/3 = 0.33)
        ({"available": True, "is_anomaly": True, "score": -0.2}, {"available": False, "is_anomaly": None}, {"available": False, "is_anomaly": None}, True, 0.33),
        # 2 active models, split 1-1 (agreement 0.5 * coverage 2/3 = 0.33)
        ({"available": True, "is_anomaly": True, "score": -0.1}, {"available": True, "is_anomaly": False}, {"available": False, "is_anomaly": None}, False, 0.33),
        # 2 active models, agree 2-0 (agreement 1.0 * coverage 2/3 = 0.67)
        ({"available": True, "is_anomaly": True, "score": -0.3}, {"available": True, "is_anomaly": True}, {"available": False, "is_anomaly": None}, True, 0.67),
        # 3 active models, majority 2-1 (agreement 2/3 * coverage 1.0 = 0.67)
        ({"available": True, "is_anomaly": True, "score": -0.1}, {"available": True, "is_anomaly": True}, {"available": True, "is_anomaly": False}, True, 0.67),
        # 3 active models, unanimous 3-0 (agreement 1.0 * coverage 1.0 = 1.0)
        ({"available": True, "is_anomaly": False, "score": 0.2}, {"available": True, "is_anomaly": False}, {"available": True, "is_anomaly": False}, False, 1.0),
    ],
)
def test_coverage_scaled_confidence(detector, iso, dbscan, lof, expected_anomaly, expected_conf):
    result = detector._ensemble_scoring(iso, dbscan, lof, df_features=None)
    assert result["is_anomaly"] is expected_anomaly
    assert result["confidence"] == expected_conf


def test_dbscan_and_lof_do_not_fake_votes(detector):
    db = detector._predict_dbscan([[0.0] * 23])
    lof = detector._predict_lof([[0.0] * 23])
    assert db["available"] is False and db["is_anomaly"] is None
    assert lof["available"] is False and lof["is_anomaly"] is None


def test_dbscan_core_sample_lookup(detector):
    detector.dbscan_core_samples = np.array([[0.0, 0.0], [10.0, 10.0]])
    detector.dbscan_core_labels = np.array([0, 1])
    detector.dbscan_params = {"eps": 2.5}

    inside = detector._predict_dbscan(np.array([[1.0, 1.0]]))
    assert inside["available"] is True
    assert inside["is_anomaly"] is False
    assert inside["cluster"] == 0

    outside = detector._predict_dbscan(np.array([[5.0, 5.0]]))
    assert outside["available"] is True
    assert outside["is_anomaly"] is True
    assert outside["cluster"] == -1


def test_rule_override_does_not_overwrite_ml_confidence(detector):
    df = pd.DataFrame([{"price": 650, "price_per_sqft": 0.59, "square_footage": 1100}])
    iso = {"available": True, "is_anomaly": False, "score": 0.1}
    off = {"available": False, "is_anomaly": None}
    result = detector._ensemble_scoring(iso, off, off, df_features=df)
    assert result["is_anomaly"] is True
    assert result["business_logic_override"] is True
    assert result["confidence"] == 0.33  # ML confidence stays honest
