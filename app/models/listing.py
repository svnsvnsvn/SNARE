"""Pydantic models for SNARE API requests and responses."""

from typing import Any, Dict, Optional
from urllib.parse import urlparse

from pydantic import BaseModel, Field, HttpUrl, field_validator

ALLOWED_LISTING_DOMAINS = (
    "craigslist.org",
    "zillow.com",
    "apartments.com",
)


def is_allowed_host(hostname: Optional[str]) -> bool:
    """Return True if hostname matches or is a subdomain of an allowed site."""
    if not hostname:
        return False
    host = hostname.lower().rstrip(".")
    return any(host == domain or host.endswith(f".{domain}") for domain in ALLOWED_LISTING_DOMAINS)


class ListingRequest(BaseModel):
    """Request payload for checking a rental listing URL."""

    url: HttpUrl

    @field_validator("url")
    @classmethod
    def validate_listing_url(cls, value: HttpUrl) -> HttpUrl:
        parsed = urlparse(str(value))
        if parsed.scheme not in ("http", "https"):
            raise ValueError("URL must use http or https.")
        if not is_allowed_host(parsed.hostname):
            allowed = ", ".join(ALLOWED_LISTING_DOMAINS)
            raise ValueError(f"URL host must be one of: {allowed}.")
        return value


class ManualListingRequest(BaseModel):
    """Request payload for checking manually entered listing details."""

    listing_id: Optional[str] = Field(default=None, max_length=120)
    source: str = Field(default="manual", max_length=40)
    listing_name: str = Field(..., min_length=1, max_length=255)
    price: float = Field(..., ge=0, le=100_000)
    address: Optional[str] = Field(default=None, max_length=255)
    city: Optional[str] = Field(default=None, max_length=100)
    state: Optional[str] = Field(default=None, max_length=20)
    postal_code: Optional[str] = Field(default=None, max_length=20)
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    bedrooms: Optional[int] = Field(default=None, ge=0, le=30)
    bathrooms: Optional[float] = Field(default=None, ge=0, le=30)
    square_footage: Optional[float] = Field(default=None, gt=0, le=50_000)
    time_posted: Optional[str] = Field(default=None, max_length=64)
    description: str = Field(default="", max_length=10_000)
    phone_number: Optional[str] = Field(default=None, max_length=32)


class AnalysisResponse(BaseModel):
    """Consistent response shape for both URL and manual checks."""

    url: str
    is_suspicious: bool
    name: str
    confidence_score: float
    anomaly_score: float
    analysis: Dict[str, Any] = Field(default_factory=dict)
    model_predictions: Dict[str, Any] = Field(default_factory=dict)
    scraped_data: Dict[str, Any] = Field(default_factory=dict)
    note: Optional[str] = None
