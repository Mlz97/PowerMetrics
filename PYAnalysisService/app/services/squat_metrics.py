"""Squat rep metrics, independent from MediaPipe and OpenCV.

The analyzer feeds 2D image landmarks in pixels (aspect corrected, so angles are
not distorted by portrait frames). MediaPipe 3D world landmarks were tried and
read ~150-160 degrees for a straight knee in 45 degree videos, so they are not
used. Vertical positions grow downwards. Field names of the rep mirror the API.
"""
import math
from dataclasses import dataclass, field
from statistics import median
from typing import List, Optional, Sequence, Tuple

from services.depth import DepthTracker
from services.jump_metrics import fatigue_index, meters_per_pixel

STANDING_KNEE_ANGLE = 160.0
DESCENT_KNEE_ANGLE = 150.0
ASCENT_RISE_DEGREES = 15.0
MIN_ASCENT_SECONDS = 0.25
ANGLE_SMOOTHING_ALPHA = 0.2
SIDE_HYSTERESIS_MARGIN = 0.15
# Lockout: first frame where the bar has completed this fraction of its rise
LOCKOUT_RISE_FRACTION = 0.98
# After the rep ends, the bar must stop rising this long before the rep is closed
LOCKOUT_SETTLE_SECONDS = 0.1
EPLEY_FACTOR = 0.0333
# Unrack/walkout: a dip is a rep attempt only if the bar drops this fraction of the leg.
# A knee bent to 120 degrees lowers the hip ~13% of the leg, to 90 degrees ~29%; the
# walkout of the reference video drops the bar ~15% while real reps drop ~80%.
MIN_BAR_DROP_LEG_RATIO = 0.2

Point = Sequence[float]


def joint_angle(a: Point, b: Point, c: Point) -> float:
    """Angle in degrees at vertex b, for 2D or 3D points."""
    ba = [p - q for p, q in zip(a, b)]
    bc = [p - q for p, q in zip(c, b)]
    norm = math.hypot(*ba) * math.hypot(*bc)
    if norm == 0:
        return 180.0
    cosine = sum(p * q for p, q in zip(ba, bc)) / norm
    return math.degrees(math.acos(max(-1.0, min(1.0, cosine))))


def aspect_corrected(point: Point, width: int, height: int) -> Tuple[float, float]:
    """Normalized image coordinates to pixels, so angles are not distorted by the aspect ratio."""
    return (point[0] * width, point[1] * height)


def concentric_velocity_ms(rise_px: float, frames: int, fps: float,
                           scale_m_per_px: Optional[float]) -> Optional[float]:
    if not scale_m_per_px or frames <= 0 or fps <= 0:
        return None
    return rise_px * scale_m_per_px / (frames / fps)


class Ema:
    def __init__(self, alpha: float = ANGLE_SMOOTHING_ALPHA, initial: float = 180.0):
        self.alpha = alpha
        self.value = initial

    def update(self, raw: float) -> float:
        self.value = self.alpha * raw + (1 - self.alpha) * self.value
        return self.value


class SideSelector:
    """Keeps the leg side stable: the other side must be clearly more visible to take over.

    At 45 degrees both legs get similar visibility scores, so picking the max per frame
    flips sides on noise. Averaging both legs would mix in the occluded leg, whose
    landmarks are guessed by the model, so one side is kept with hysteresis instead.
    """

    def __init__(self, margin: float = SIDE_HYSTERESIS_MARGIN):
        self.margin = margin
        self.side: Optional[str] = None

    def update(self, left: float, right: float) -> str:
        if self.side is None:
            self.side = "RIGHT" if right > left else "LEFT"
        elif self.side == "LEFT" and right > left + self.margin:
            self.side = "RIGHT"
        elif self.side == "RIGHT" and left > right + self.margin:
            self.side = "LEFT"
        return self.side


@dataclass(frozen=True)
class SquatSample:
    frame_index: int
    knee_angle: float  # smoothed
    hip_angle: float  # smoothed
    hip_y: float  # image pixels, growing downwards
    knee_y: float
    shoulder_y_px: Optional[float] = None  # bar proxy, image pixels
    leg_length_px: Optional[float] = None  # hip-ankle, image pixels


@dataclass
class SquatRep:
    repNumber: int
    valid: bool
    minHipAngle: float
    minKneeAngle: float
    concentricVelocity: Optional[float] = None  # m/s, None without a height
    risePxPerSecond: Optional[float] = None  # unit-free basis for the fatigue ratio


@dataclass
class SquatSessionMetrics:
    averageConcentricVelocity: Optional[float]
    estimatedRM: Optional[float]
    fatigueIndex: float


class SquatRepCounter:
    """STANDING -> DESCENDING -> ASCENDING state machine fed one sample per frame.

    A rep is counted when the knee straightens again (> 160) after an ascent of at
    least 0.25 s. Its velocity is closed a bit later, once the bar stops rising, so the
    window covers the whole rise from the bottom to lockout. update() returns the rep
    when it is closed.
    """

    def __init__(self, fps: float, height_cm: Optional[float] = None):
        self.fps = fps
        self.height_cm = height_cm
        self.min_ascent_frames = int(fps * MIN_ASCENT_SECONDS)
        self.settle_frames = max(1, round(fps * LOCKOUT_SETTLE_SECONDS))
        self.state = "STANDING"
        self.rep_count = 0
        self.valid_reps = 0
        self.reps: List[SquatRep] = []
        self._standing_legs: List[float] = []
        self._standing_bar: List[float] = []
        self._depth = DepthTracker(min_frames=2)
        self._pending: Optional[SquatRep] = None
        self._pending_track: List[Tuple[int, float]] = []
        self._pending_bottom = 0
        self._reset_rep()

    def _reset_rep(self) -> None:
        self._min_knee = 180.0
        self._min_hip = 180.0
        self._frames_in_ascent = 0
        self._depth.reset()
        self._track: List[Tuple[int, float]] = []

    def update(self, sample: SquatSample) -> Optional[SquatRep]:
        closed = None
        knee = sample.knee_angle
        if knee > STANDING_KNEE_ANGLE and self.state == "STANDING":
            if sample.leg_length_px:
                self._standing_legs.append(sample.leg_length_px)
            if sample.shoulder_y_px is not None:
                self._standing_bar.append(sample.shoulder_y_px)

        if self._pending is not None:
            if knee < DESCENT_KNEE_ANGLE:
                closed = self._close_pending()
            else:
                self._add_point(self._pending_track, sample)
                if self._settled():
                    closed = self._close_pending()

        if self.state != "STANDING":
            self._add_point(self._track, sample)

        if knee > STANDING_KNEE_ANGLE:
            if (self.state == "ASCENDING" and self._frames_in_ascent >= self.min_ascent_frames
                    and self._bar_dropped_enough()):
                self._count_rep()
            if self.state != "STANDING":
                self._reset_rep()
            self.state = "STANDING"

        if knee < DESCENT_KNEE_ANGLE:
            if self.state == "STANDING":
                self.state = "DESCENDING"
                self._add_point(self._track, sample)
            self._depth.update(hip_y=sample.hip_y, knee_y=sample.knee_y)
            if self.state == "DESCENDING":
                self._min_knee = min(self._min_knee, knee)
                self._min_hip = min(self._min_hip, sample.hip_angle)
                if knee > self._min_knee + ASCENT_RISE_DEGREES:
                    self.state = "ASCENDING"
            if self.state == "ASCENDING":
                self._frames_in_ascent += 1
        return closed

    def _bar_dropped_enough(self) -> bool:
        """Ignores unrack/walkout dips; without a standing reference the knee trigger decides."""
        if not self._standing_legs or not self._standing_bar or not self._track:
            return True
        drop = max(y for _, y in self._track) - median(self._standing_bar)
        return drop >= MIN_BAR_DROP_LEG_RATIO * median(self._standing_legs)

    def finish(self) -> Optional[SquatRep]:
        """Closes the last rep at the end of the video."""
        return self._close_pending() if self._pending is not None else None

    @staticmethod
    def _add_point(track: List[Tuple[int, float]], sample: SquatSample) -> None:
        if sample.shoulder_y_px is not None:
            track.append((sample.frame_index, sample.shoulder_y_px))

    def _count_rep(self) -> None:
        self.rep_count += 1
        valid = self._depth.depth_reached
        if valid:
            self.valid_reps += 1
        rep = SquatRep(repNumber=self.rep_count, valid=valid,
                       minHipAngle=self._min_hip, minKneeAngle=self._min_knee)
        self.reps.append(rep)
        self._pending = rep
        if self._track:
            # Bottom of the rep: lowest bar position (largest y), first occurrence
            bottom = max(range(len(self._track)), key=lambda i: (self._track[i][1], -i))
            self._pending_track = self._track[bottom:]
        else:
            self._pending_track = []

    def _settled(self) -> bool:
        if not self._pending_track:
            return True
        top_index = min(range(len(self._pending_track)), key=lambda i: (self._pending_track[i][1], i))
        return self._pending_track[-1][0] - self._pending_track[top_index][0] >= self.settle_frames

    def _close_pending(self) -> SquatRep:
        rep, track = self._pending, self._pending_track
        self._pending, self._pending_track = None, []
        if len(track) < 2:
            return rep
        bottom_frame, bottom_y = track[0]
        full_rise = bottom_y - min(y for _, y in track)
        if full_rise <= 0:
            return rep
        lockout_frame, lockout_y = next((f, y) for f, y in track
                                        if bottom_y - y >= LOCKOUT_RISE_FRACTION * full_rise)
        frames = lockout_frame - bottom_frame
        rise_px = bottom_y - lockout_y
        if frames > 0:
            rep.risePxPerSecond = rise_px / (frames / self.fps)
            scale = meters_per_pixel(median(self._standing_legs), self.height_cm) if self._standing_legs else None
            rep.concentricVelocity = concentric_velocity_ms(rise_px, frames, self.fps, scale)
        return rep


def summarize(counter: SquatRepCounter, weight_kg: Optional[float]) -> SquatSessionMetrics:
    counter.finish()
    velocities = [r.concentricVelocity for r in counter.reps if r.concentricVelocity is not None]
    # Epley 1RM = weight * (1 + 0.0333 * valid reps): depends on reps, not on velocity
    est_rm = weight_kg * (1 + EPLEY_FACTOR * counter.valid_reps) if weight_kg else None
    # Velocity drop between the first and the last rep; px/s is enough because the scale cancels
    ends = [counter.reps[0].risePxPerSecond, counter.reps[-1].risePxPerSecond] if counter.reps else []
    fatigue = fatigue_index(ends) if len(counter.reps) >= 2 and None not in ends else 0.0
    return SquatSessionMetrics(
        averageConcentricVelocity=sum(velocities) / len(velocities) if velocities else None,
        estimatedRM=est_rm,
        fatigueIndex=fatigue,
    )
