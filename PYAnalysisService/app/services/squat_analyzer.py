import cv2
import mediapipe as mp
import logging
import math
from models import PythonRepDetail, PythonAnalysisResponse
from services.analysis_limits import Deadline, no_person_detected
from services.frame_errors import FrameErrorLog
from services.jump_metrics import resolve_fps
from services.squat_metrics import (
    Ema, SideSelector, SquatRepCounter, SquatSample, aspect_corrected, joint_angle, summarize,
)
from services.video_normalizer import normalized_video, video_unreadable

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
        joints = sides[side_selector.update(left=visibility["LEFT"], right=visibility["RIGHT"])]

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
        )

    def analyze(self) -> PythonAnalysisResponse:
        # Se analiza una copia normalizada (H.264, FPS constante, ya rotada); no se genera video anotado.
        # El limite del analisis empieza aqui y tambien acota ffprobe/ffmpeg.
        deadline = Deadline.start()
        with normalized_video(self.video_path, budget=deadline) as source:
            return self._analyze(source, deadline)

    def _analyze(self, source_path: str, deadline: Deadline) -> PythonAnalysisResponse:
        cap = cv2.VideoCapture(source_path)
        try:
            if not cap.isOpened():
                logger.warning(f"OpenCV could not open video {self.video_path}")
                raise video_unreadable()

            fps = resolve_fps(cap.get(cv2.CAP_PROP_FPS))
            width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
            height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
            return self._process(cap, fps, width, height, deadline)
        finally:
            cap.release()

    def _process(self, cap, fps, width, height, deadline: Deadline) -> PythonAnalysisResponse:
        counter = SquatRepCounter(fps=fps, height_cm=self.height_cm)
        side_selector = SideSelector()
        knee_ema, hip_ema = Ema(), Ema()

        frame_errors = FrameErrorLog(logger)
        frame_index = 0
        detected_frames = 0

        # Normalization may have used up the limit: do not load the pose model for nothing
        deadline.check()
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

                if results.pose_landmarks:
                    detected_frames += 1
                    try:
                        sample = self._sample(results, frame_index, width, height,
                                              side_selector, knee_ema, hip_ema)
                        counter.update(sample)
                    except Exception as e:
                        frame_errors.record(frame_index, e)

        frame_errors.log_summary(frame_index)
        if frame_index == 0:
            logger.warning(f"No frame could be read from video {self.video_path}")
            raise video_unreadable()
        if detected_frames == 0:
            raise no_person_detected()

        metrics = summarize(counter, self.weight_kg)

        return PythonAnalysisResponse(
            sessionId=self.session_id,
            processedVideoFilePath=None,
            totalReps=counter.rep_count,
            validReps=counter.valid_reps,
            reps=[PythonRepDetail(repNumber=r.repNumber, valid=r.valid, minHipAngle=r.minHipAngle,
                                  minKneeAngle=r.minKneeAngle, concentricVelocity=r.concentricVelocity)
                  for r in counter.reps],
            averageConcentricVelocity=metrics.averageConcentricVelocity,
            estimatedRM=metrics.estimatedRM,
            fatigueIndex=metrics.fatigueIndex,
        )
