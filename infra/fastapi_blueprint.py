"""
Quantiva — Python FastAPI Neural Inference Service Contract
Connect this service via QUANTIVA_MODEL_URL in the backend environment to enable
60-day BiLSTM + Cross-Modal Fusion inference and walk-forward neural backtesting.
"""
from typing import List, Literal, Optional
from pydantic import BaseModel, Field


class PriceBar(BaseModel):
    date: str
    open: float
    high: float
    low: float
    close: float
    volume: float


class SentimentEvent(BaseModel):
    published_at: str
    vader_compound: float = Field(ge=-1.0, le=1.0)
    textblob_polarity: float = Field(ge=-1.0, le=1.0)
    keyword_weight: float = Field(ge=0.0)


class AlphaInferenceRequest(BaseModel):
    symbol: str = Field(pattern=r"^[A-Z0-9.=^\-]{1,16}$")
    price_window_60d: List[PriceBar] = Field(min_length=60, max_length=60)
    sentiment_events: List[SentimentEvent] = Field(default_factory=list)


class AlphaInferenceResponse(BaseModel):
    symbol: str
    direction: Literal["LONG", "SHORT", "FLAT"]
    alpha_score: float = Field(ge=-1.0, le=1.0)
    confidence: float = Field(ge=0.0, le=1.0)
    regime: Literal["Bull", "Bear", "Neutral"]
    sentiment: Literal["Positive", "Negative", "Neutral"]
    crisis_mode: bool
    rmse_validation: Optional[float] = None
    contributing_factors: List[str]
