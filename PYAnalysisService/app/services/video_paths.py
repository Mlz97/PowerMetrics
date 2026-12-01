import logging
import os

logger = logging.getLogger(__name__)


def analyzed_output_path(video_path: str) -> str:
    """Path for the annotated video, always distinct from the input regardless of its extension."""
    base, _ = os.path.splitext(video_path)
    return f"{base}_analyzed.mp4"


def remove_partial_output(path: str) -> None:
    """Removes the annotated video left by a failed analysis; a removal error is logged, not raised."""
    try:
        if os.path.exists(path):
            os.remove(path)
    except OSError:
        logger.exception("Could not remove partial annotated video %s", path)
