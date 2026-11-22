import cv2
import mediapipe as mp
import logging
import math
from typing import Optional
from models import PythonRepDetail, PythonAnalysisResponse
from services.analysis_limits import Deadline, no_person_detected
from services.frame_errors import FrameErrorLog
from services.jump_metrics import resolve_fps
from services.squat_metrics import (
    Ema, SideSelector, SquatRep, SquatRepCounter, SquatSample, aspect_corrected, joint_angle, summarize,
)
from services.video_normalizer import make_browser_playable, normalized_video, video_unreadable
from services.video_paths import analyzed_output_path, remove_partial_output

logger = logging.getLogger(__name__)

MIN_LEG_VISIBILITY = 0.3
# Heavy landmark model: more precise when the body is rotated (45 degree videos)
POSE_MODEL_COMPLEXITY = 2


class SquatAnalyzer:
    def __init__(self, session_id: int, video_path: str, weight_kg: float = None, height_cm: float = None):
        self.session_id = session_id
        self.video_path = video_path
        self.weight_kg = weight_kg
        self.height_cm = height_cm

        self.mp_drawing = mp.solutions.drawing_utils
        self.mp_pose = mp.solutions.pose

    def _open_pose(self):
        kwargs = dict(min_detection_confidence=0.5, min_tracking_confidence=0.5)
        try:
            return self.mp_pose.Pose(model_complexity=POSE_MODEL_COMPLEXITY, **kwargs)
        except Exception as e:
            # The heavy model is downloaded on first use; without network or write access keep the full model
            logger.warning(f"Pose model complexity {POSE_MODEL_COMPLEXITY} unavailable ({e}); using 1")
            return self.mp_pose.Pose(model_complexity=1, **kwargs)

    def _sample(self, results, frame_index, width, height, side_selector, knee_ema, hip_ema):
        """Per-frame sample: angles, depth and bar position from image landmarks in pixels."""
        pose = self.mp_pose.PoseLandmark
        image = results.pose_landmarks.landmark
        sides = {
            "LEFT": (pose.LEFT_SHOULDER, pose.LEFT_HIP, pose.LEFT_KNEE, pose.LEFT_ANKLE),
            "RIGHT": (pose.RIGHT_SHOULDER, pose.RIGHT_HIP, pose.RIGHT_KNEE, pose.RIGHT_ANKLE),
        }
        visibility = {s: sum(image[j.value].visibility for j in joints[1:]) / 3.0 for s, joints in sides.items()}
        if max(visibility.values()) < MIN_LEG_VISIBILITY:
            raise ValueError("Visibilidad general de las piernas demasiado baja")
        side = side_selector.update(left=visibility["LEFT"], right=visibility["RIGHT"])
        joints = sides[side]

        # 2D pixels: 3D world landmarks misread knee extension at 45 degrees (see squat_metrics)
        pixels = [aspect_corrected((image[j.value].x, image[j.value].y), width, height) for j in joints]
        shoulder, hip, knee, ankle = pixels

        # Bar proxy: midpoint of both shoulders (the bar rests on both), independent of the side
        shoulder_y = (image[pose.LEFT_SHOULDER.value].y + image[pose.RIGHT_SHOULDER.value].y) / 2 * height
        return SquatSample(
            frame_index=frame_index,
            knee_angle=knee_ema.update(joint_angle(hip, knee, ankle)),
            hip_angle=hip_ema.update(joint_angle(shoulder, hip, knee)),
            hip_y=hip[1],
            knee_y=knee[1],
            shoulder_y_px=shoulder_y,
            leg_length_px=math.dist(hip, ankle),
        ), side, knee

    @staticmethod
    def _draw_last_rep(image, rep: SquatRep, width, height):
        """Large 'REP n · 0.52 m/s' at the bottom of the frame ('REP n' without velocity)."""
        parts = [f"REP {rep.repNumber}"]
        if rep.concentricVelocity is not None:
            parts.append(f"{rep.concentricVelocity:.2f} m/s")
        font, thickness = cv2.FONT_HERSHEY_DUPLEX, 3
        gap_unit = 0.9  # dot separator width in text heights
        base_w = sum(cv2.getTextSize(p, font, 1.0, thickness)[0][0] for p in parts)
        base_h = cv2.getTextSize(parts[0], font, 1.0, thickness)[0][1]
        base_w += (len(parts) - 1) * gap_unit * 2 * base_h
        scale = min(2.0, 0.9 * width / base_w)
        text_h = int(base_h * scale)
        gap = int(gap_unit * text_h)
        total_w = int(base_w * scale)
        x = (width - total_w) // 2
        y = height - int(0.06 * height)
        pad = max(8, text_h // 3)
        overlay = image.copy()
        cv2.rectangle(overlay, (x - pad, y - text_h - pad), (x + total_w + pad, y + pad), (0, 0, 0), -1)
        cv2.addWeighted(overlay, 0.55, image, 0.45, 0, image)
        color = (80, 220, 80) if rep.valid else (60, 60, 230)
        for i, part in enumerate(parts):
            if i > 0:
                cv2.circle(image, (x + gap, y - text_h // 2), max(3, text_h // 8), color, -1, cv2.LINE_AA)
                x += 2 * gap
            cv2.putText(image, part, (x, y), font, scale, color, thickness, cv2.LINE_AA)
            x += cv2.getTextSize(part, font, scale, thickness)[0][0]

    def analyze(self) -> PythonAnalysisResponse:
        # Se analiza una copia normalizada (H.264, FPS constante, ya rotada); el anotado sigue junto al original
        deadline = Deadline.start()
        with normalized_video(self.video_path) as source:
            return self._analyze(source, deadline)

    def _analyze(self, source_path: str, deadline: Deadline) -> PythonAnalysisResponse:
        cap = cv2.VideoCapture(source_path)

        if not cap.isOpened():
            cap.release()
            logger.warning(f"OpenCV could not open video {self.video_path}")
            raise video_unreadable()

        fps = resolve_fps(cap.get(cv2.CAP_PROP_FPS))
        width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
        height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))

        out_path = analyzed_output_path(self.video_path)
        out = cv2.VideoWriter(out_path, cv2.VideoWriter_fourcc(*'mp4v'), fps, (width, height))
        try:
            return self._process(cap, out, out_path, fps, width, height, deadline)
        except BaseException:
            # Any failure (rejection, timeout or unexpected) leaves no partial annotated video behind
            cap.release()
            out.release()
            remove_partial_output(out_path)
            raise

    def _process(self, cap, out, out_path, fps, width, height, deadline: Deadline) -> PythonAnalysisResponse:
        counter = SquatRepCounter(fps=fps, height_cm=self.height_cm)
        side_selector = SideSelector()
        knee_ema, hip_ema = Ema(), Ema()
        last_rep: Optional[SquatRep] = None

        frame_errors = FrameErrorLog(logger)
        frame_index = 0
        detected_frames = 0

        with self._open_pose() as pose:
            while cap.isOpened():
                ret, frame = cap.read()
                if not ret:
                    break
                deadline.check()
                frame_index += 1

                image = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                image.flags.writeable = False
                results = pose.process(image)
                image.flags.writeable = True
                image = cv2.cvtColor(image, cv2.COLOR_RGB2BGR)

                if results.pose_landmarks:
                    detected_frames += 1
                    try:
                        sample, side, knee_px = self._sample(results, frame_index, width, height,
                                                             side_selector, knee_ema, hip_ema)
                        closed = counter.update(sample)
                        if closed is not None:
                            last_rep = closed

                        cv2.putText(image, str(int(sample.knee_angle)), tuple(int(v) for v in knee_px),
                                    cv2.FONT_HERSHEY_SIMPLEX, 1, (255, 255, 255), 2, cv2.LINE_AA)
                        cv2.putText(image, f"STATE: {counter.state}", (15, 40),
                                    cv2.FONT_HERSHEY_SIMPLEX, 1, (0, 0, 0), 2, cv2.LINE_AA)
                        cv2.putText(image, f"REPS: {counter.valid_reps}/{counter.rep_count}", (15, 80),
                                    cv2.FONT_HERSHEY_SIMPLEX, 1,
                                    (255, 255, 255) if counter.state == "STANDING" else (0, 255, 0), 2, cv2.LINE_AA)
                        cv2.putText(image, f"SIDE: {side}", (15, 120),
                                    cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 255, 255), 2, cv2.LINE_AA)
                    except Exception as e:
                        frame_errors.record(frame_index, e)

                    self.mp_drawing.draw_landmarks(image, results.pose_landmarks, self.mp_pose.POSE_CONNECTIONS)

                if last_rep is not None:
                    self._draw_last_rep(image, last_rep, width, height)
                out.write(image)

        cap.release()
        frame_errors.log_summary(frame_index)
        out.release()
        if frame_index == 0:
            logger.warning(f"No frame could be read from video {self.video_path}")
            raise video_unreadable()
        if detected_frames == 0:
            raise no_person_detected()
        make_browser_playable(out_path)

        metrics = summarize(counter, self.weight_kg)

        return PythonAnalysisResponse(
            sessionId=self.session_id,
            processedVideoFilePath=out_path,
            totalReps=counter.rep_count,
            validReps=counter.valid_reps,
            reps=[PythonRepDetail(repNumber=r.repNumber, valid=r.valid, minHipAngle=r.minHipAngle,
                                  minKneeAngle=r.minKneeAngle, concentricVelocity=r.concentricVelocity)
                  for r in counter.reps],
            averageConcentricVelocity=metrics.averageConcentricVelocity,
            estimatedRM=metrics.estimatedRM,
            fatigueIndex=metrics.fatigueIndex,
        )
