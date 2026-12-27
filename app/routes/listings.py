"""API routes for checking rental listings and inspecting model status."""

import logging
from typing import Any, Dict

from fastapi import APIRouter, HTTPException

from app.models.listing import AnalysisResponse, ListingRequest, ManualListingRequest
from app.scrapers.scrapeData import save_scraped_data, scrape_listing
from ml.anomaly_detector import SNAREAnomalyDetector

logger = logging.getLogger(__name__)
router = APIRouter()

# Initialize the anomaly detector once when the module loads.
try:
    anomaly_detector = SNAREAnomalyDetector()
    logger.info("SNARE anomaly detector initialized successfully")
except Exception as exc:
    logger.warning("Could not initialize anomaly detector: %s", exc)
    anomaly_detector = None


def _analyze_listing(url: str, listing_data: Dict[str, Any]) -> AnalysisResponse:
    """Run anomaly detection on a listing dict and build a consistent response."""
    if anomaly_detector and listing_data:
        anomaly_results = anomaly_detector.detect_anomaly(listing_data)
        note = anomaly_results.get("note")
    else:
        anomaly_results = {
            "is_suspicious": False,
            "confidence_score": 0.0,
            "anomaly_score": 0.0,
        }
        note = "Anomaly detector not available"

    return AnalysisResponse(
        url=url,
        is_suspicious=bool(anomaly_results.get("is_suspicious", False)),
        name=listing_data.get("listing_name") or "Unknown",
        confidence_score=float(anomaly_results.get("confidence_score", 0.0)),
        anomaly_score=float(anomaly_results.get("anomaly_score", 0.0)),
        analysis=anomaly_results.get("feature_analysis", {}),
        model_predictions=anomaly_results.get("model_predictions", {}),
        scraped_data=listing_data,
        note=note,
    )


@router.post("/check_listing", response_model=AnalysisResponse)
async def check_listing(request: ListingRequest) -> AnalysisResponse:
    """Scrape a supported rental listing URL and run anomaly detection."""
    target_url = str(request.url)
    try:
        result = scrape_listing(target_url)
        if not result:
            raise HTTPException(
                status_code=422,
                detail="Could not extract listing data from that URL.",
            )

        listing_list, source = result
        listing_data = listing_list[0] if listing_list else None
        if not listing_data:
            raise HTTPException(
                status_code=422,
                detail="No listing details were found at that URL.",
            )

        save_scraped_data(listing_list, source)
        return _analyze_listing(target_url, listing_data)
    except HTTPException:
        raise
    except Exception:
        logger.exception("Failed to check listing URL: %s", target_url)
        raise HTTPException(status_code=500, detail="Internal error while checking listing.")


@router.post("/check_manual_listing", response_model=AnalysisResponse)
async def check_manual_listing(request: ManualListingRequest) -> AnalysisResponse:
    """Analyze manually entered listing data for anomalies."""
    try:
        listing_data = request.model_dump(exclude_none=True)
        return _analyze_listing("manual_entry", listing_data)
    except Exception:
        logger.exception("Failed to check manual listing")
        raise HTTPException(status_code=500, detail="Internal error while checking listing.")


@router.get("/model_info")
async def get_model_info() -> Dict[str, Any]:
    """Get information about the loaded anomaly detection models."""
    if not anomaly_detector:
        return {
            "error": "Anomaly detector not available",
            "models_loaded": False,
        }
    try:
        return anomaly_detector.get_model_info()
    except Exception:
        logger.exception("Failed to read model info")
        raise HTTPException(status_code=500, detail="Internal error while reading model info.")
