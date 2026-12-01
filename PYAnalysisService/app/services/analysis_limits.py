"""Time limit of an analysis: bounds the ffprobe/ffmpeg normalization and is checked frame by frame."""
import logging
import os
import time

from services.video_normalizer import ANALYSIS_TIMEOUT, NO_PERSON_DETECTED, VideoRejected

logger = logging.getLogger(__name__)

MAX_ANALYSIS_SECONDS_ENV = "PWR_MAX_ANALYSIS_SECONDS"
DEFAULT_MAX_ANALYSIS_SECONDS = 600.0


def _now() -> float:
    return time.monotonic()


def max_analysis_seconds() -> float:
    """Limit from PWR_MAX_ANALYSIS_SECONDS, read per analysis; invalid or non-positive values use 600."""
    raw = os.getenv(MAX_ANALYSIS_SECONDS_ENV)
    if raw is None:
        return DEFAULT_MAX_ANALYSIS_SECONDS
    try:
        value = float(raw)
    except ValueError:
        value = 0.0
    if value > 0:
        return value
    logger.warning("Invalid %s=%r; using %.0f s", MAX_ANALYSIS_SECONDS_ENV, raw, DEFAULT_MAX_ANALYSIS_SECONDS)
    return DEFAULT_MAX_ANALYSIS_SECONDS


class Deadline:
    """Started when the analysis starts; `check()` rejects once the limit has been passed."""

    def __init__(self, limit_seconds: float):
        self.limit_seconds = limit_seconds
        self.started = _now()

    @classmethod
    def start(cls) -> "Deadline":
        return cls(max_analysis_seconds())

    def remaining(self) -> float:
        """Seconds left before the limit (zero or negative once it is reached)."""
        return self.limit_seconds - (_now() - self.started)

    def rejection(self) -> VideoRejected:
        return VideoRejected(ANALYSIS_TIMEOUT, f"El análisis superó el límite de {self.limit_seconds:.0f} s")

    def check(self) -> None:
        if _now() - self.started > self.limit_seconds:
            raise self.rejection()


def no_person_detected() -> VideoRejected:
    return VideoRejected(NO_PERSON_DETECTED, "No se detecta a la persona en el vídeo")
