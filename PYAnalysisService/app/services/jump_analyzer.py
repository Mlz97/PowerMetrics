import logging
import math

import cv2
import mediapipe as mp

from models import PythonAnalysisResponse, PythonJumpDetail
from services.analysis_limits import Deadline, no_person_detected
from services.jump_metrics import FrameSample, analyze_jumps, is_low_fps, resolve_fps
from services.video_normalizer import normalized_video, video_unreadable

logger = logging.getLogger(__name__)

MIN_LEG_VISIBILITY = 0.3
MIN_FOOT_VISIBILITY = 0.5


class JumpAnalyzer:
    def __init__(self, session_id: int, video_path: str, body_weight_kg: float = None, height_cm: float = None):
        self.session_id = session_id
        self.video_path = video_path
        self.body_weight_kg = body_weight_kg
        self.height_cm = height_cm

        self.mp_pose = mp.solutions.pose

    @staticmethod
    def calculate_angle(a, b, c):
        """Angulo en el vertice b formado por los puntos a b c."""
        radians = math.atan2(c[1] - b[1], c[0] - b[0]) - math.atan2(a[1] - b[1], a[0] - b[0])
        angle = abs(math.degrees(radians))
        return 360 - angle if angle > 180.0 else angle

    def _point(self, landmarks, landmark, width, height):
        lm = landmarks[landmark.value]
        return (lm.x * width, lm.y * height), lm.visibility

    def _sample(self, landmarks, width, height) -> FrameSample:
        pose = self.mp_pose.PoseLandmark
        sides = {
            "LEFT": (pose.LEFT_HIP, pose.LEFT_KNEE, pose.LEFT_ANKLE),
            "RIGHT": (pose.RIGHT_HIP, pose.RIGHT_KNEE, pose.RIGHT_ANKLE),
        }
        # Lado mas visible del cuerpo (el video se graba de perfil)
        best_side, best_visibility = None, 0.0
        for side, joints in sides.items():
            visibility = sum(landmarks[j.value].visibility for j in joints) / 3.0
            if visibility > best_visibility:
                best_side, best_visibility = side, visibility

        hip_y = knee_angle = leg_length = None
        if best_visibility >= MIN_LEG_VISIBILITY:
            hip, knee, ankle = (self._point(landmarks, j, width, height)[0] for j in sides[best_side])
            hip_y = hip[1]
            knee_angle = self.calculate_angle(hip, knee, ankle)
            leg_length = math.dist(hip, ankle)

        # Altura de los pies: media de talones y puntas visibles de ambos pies
        feet = [pose.LEFT_HEEL, pose.RIGHT_HEEL, pose.LEFT_FOOT_INDEX, pose.RIGHT_FOOT_INDEX]
        foot_points = [self._point(landmarks, f, width, height) for f in feet]
        visible_feet = [p[1] for p, visibility in foot_points if visibility >= MIN_FOOT_VISIBILITY]
        foot_y = sum(visible_feet) / len(visible_feet) if visible_feet else None

        return FrameSample(foot_y=foot_y, hip_y=hip_y, knee_angle=knee_angle, leg_length_px=leg_length)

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
        frames = []
        detected_frames = 0
        # Normalization may have used up the limit: do not load the pose model for nothing
        deadline.check()
        with self.mp_pose.Pose(min_detection_confidence=0.5, min_tracking_confidence=0.5) as pose:
            while cap.isOpened():
                ret, frame = cap.read()
                if not ret:
                    break
                deadline.check()

                image = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                image.flags.writeable = False
                results = pose.process(image)

                if results.pose_landmarks:
                    detected_frames += 1
                    sample = self._sample(results.pose_landmarks.landmark, width, height)
                else:
                    sample = FrameSample(foot_y=None, hip_y=None, knee_angle=None, leg_length_px=None)

                frames.append(sample)

        if not frames:
            logger.warning(f"No frame could be read from video {self.video_path}")
            raise video_unreadable()
        if detected_frames == 0:
            raise no_person_detected()

        metrics = analyze_jumps(frames, fps, self.body_weight_kg, self.height_cm)

        return PythonAnalysisResponse(
            sessionId=self.session_id,
            exerciseType="VERTICAL_JUMP",
            processedVideoFilePath=None,
            videoFps=fps,
            lowFpsWarning=is_low_fps(fps),
            totalJumps=len(metrics.jumps),
            jumps=[PythonJumpDetail(**vars(jump)) for jump in metrics.jumps],
            bestJumpHeightCm=metrics.bestJumpHeightCm,
            avgJumpHeightCm=metrics.avgJumpHeightCm,
            peakPowerW=metrics.peakPowerW,
            fatigueIndex=metrics.fatigueIndex,
        )
