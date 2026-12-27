"""Tests for SNARE request/response validation models."""

import pytest
from pydantic import ValidationError

from app.models.listing import ListingRequest, ManualListingRequest, is_allowed_host


@pytest.mark.parametrize(
    "host,expected",
    [
        ("miami.craigslist.org", True),
        ("www.zillow.com", True),
        ("apartments.com", True),
        ("evil.com", False),
        ("fakezillow.com", False),
        ("zillow.com.evil.com", False),
        (None, False),
    ],
)
def test_is_allowed_host(host, expected):
    assert is_allowed_host(host) is expected


def test_listing_request_accepts_supported_url():
    req = ListingRequest(url="https://miami.craigslist.org/mdc/apa/d/test/12345.html")
    assert "craigslist.org" in str(req.url)


@pytest.mark.parametrize(
    "bad_url",
    [
        "http://127.0.0.1:8000/model_info",
        "http://evil.com/?next=zillow.com",
        "file:///etc/passwd",
        "not-a-url",
    ],
)
def test_listing_request_rejects_disallowed_urls(bad_url):
    with pytest.raises(ValidationError):
        ListingRequest(url=bad_url)


def test_manual_listing_request_validates_bounds():
    ok = ManualListingRequest(listing_name="2BR Miami", price=1600, bedrooms=2, bathrooms=1)
    assert ok.price == 1600

    with pytest.raises(ValidationError):
        ManualListingRequest(listing_name="Negative price", price=-100)

    with pytest.raises(ValidationError):
        ManualListingRequest(listing_name="Zero sqft", price=1000, square_footage=0)
