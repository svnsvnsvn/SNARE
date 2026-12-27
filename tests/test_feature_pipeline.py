"""Tests for SNAREFeaturePipeline single-listing safety."""

import json
import os

import pytest

from ml.feature_pipeline import SNAREFeaturePipeline


@pytest.fixture
def pipeline():
    if not os.path.exists("ml/feature_scaler.pkl"):
        pytest.skip("Saved model artifacts not present in ml/")
    return SNAREFeaturePipeline("ml/")


def test_transform_minimal_listing_does_not_crash(pipeline):
    # Missing address, city, state, postal_code, square_footage, time_posted, lat/lon
    df = pipeline.transform_listing({"listing_name": "Bare ad", "price": 1200})
    with open("ml/feature_config.json", "r") as f:
        expected_features = json.load(f)["features"]
    assert list(df.columns) == expected_features
    assert len(df) == 1
    assert not df.isna().any().any()


def test_missing_coordinates_do_not_default_to_50km(pipeline):
    df = pipeline.transform_listing({"listing_name": "No coords", "price": 1500})
    assert float(df.iloc[0]["distance_from_city_center"]) == 10.0


def test_zero_sqft_and_bad_timestamp_are_handled(pipeline):
    df = pipeline.transform_listing(
        {
            "listing_name": "Bad inputs",
            "price": 1500,
            "square_footage": 0,
            "time_posted": "not-a-date",
            "description": "Call 555-123-4567! Act now!!",
        }
    )
    assert not df.isna().any().any()
    assert int(df.iloc[0]["post_hour"]) == 12
    assert bool(df.iloc[0]["has_contact_info"]) is True
