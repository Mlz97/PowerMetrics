"""Rejections of POST /analyze: stable codes in the 422 body, deadline and work directory cleanup.

Goes through the FastAPI app as an ASGI call (no httpx needed) with real OpenCV videos written to a
temp directory; MediaPipe's Pose is replaced by a fake so no model is needed.
"""
import asyncio
import itertools
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "app"))

import cv2  # noqa: E402
import mediapipe as mp  # noqa: E402
import numpy as np  # noqa: E402
from mediapipe.framework.formats import landmark_pb2  # noqa: E402

import main  # noqa: E402
from services import video_normalizer  # noqa: E402
from services.video_normalizer import VideoRejected, normalized_video  # noqa: E402


def call_analyze(payload: dict):
    """POST /analyze through the ASGI app; returns (status, parsed JSON body)."""
    body = json.dumps(payload).encode()
    messages = []
    received = False

    async def receive():
        nonlocal received
        if not received:
            received = True
            return {"type": "http.request", "body": body, "more_body": False}
        return {"type": "http.disconnect"}

    async def send(message):
        messages.append(message)

    scope = {
        "type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": "POST",
        "scheme": "http", "path": "/analyze", "raw_path": b"/analyze", "query_string": b"", "root_path": "",
        "headers": [(b"content-type", b"application/json"), (b"host", b"test")],
        "client": ("test", 1), "server": ("test", 80),
    }
    asyncio.run(main.app(scope, receive, send))
    start = next(m for m in messages if m["type"] == "http.response.start")
    content = b"".join(m.get("body", b"") for m in messages if m["type"] == "http.response.body")
    return start["status"], json.loads(content)


def write_video(path: str, frames: int, size=(64, 48), fps=30.0) -> str:
    out = cv2.VideoWriter(path, cv2.VideoWriter_fourcc(*"mp4v"), fps, size)
    for i in range(frames):
        out.write(np.full((size[1], size[0], 3), (i * 20) % 255, dtype=np.uint8))
    out.release()
    return path


def standing_landmarks():
    """A person standing side-on: shoulders above hips above knees above ankles, all visible."""
    pose = mp.solutions.pose.PoseLandmark
    landmarks = landmark_pb2.NormalizedLandmarkList()
    for _ in range(33):
        landmarks.landmark.add(x=0.5, y=0.5, visibility=0.9)
    heights = {
        "SHOULDER": (0.30, 0.50), "HIP": (0.50, 0.51), "KNEE": (0.70, 0.52), "ANKLE": (0.90, 0.50),
        "HEEL": (0.95, 0.48), "FOOT_INDEX": (0.95, 0.55),
    }
    for name, (y, x) in heights.items():
        for side in ("LEFT", "RIGHT"):
            lm = landmarks.landmark[pose[f"{side}_{name}"].value]
            lm.x, lm.y = x, y
    return landmarks


class FakePose:
    def __init__(self, landmarks):
        self.landmarks = landmarks

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def process(self, image):
        return SimpleNamespace(pose_landmarks=self.landmarks)


class AnalyzeEndpointTestBase(unittest.TestCase):

    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="pwr-analysis-")
        self.addCleanup(shutil.rmtree, self.tmp, ignore_errors=True)
        self.video = os.path.join(self.tmp, "a.mp4")
        self.poses_opened = 0
        # Deterministic regardless of whether ffmpeg is installed on the machine running the tests
        for patcher in (mock.patch.object(video_normalizer, "ffmpeg_available", return_value=False),
                        mock.patch.object(video_normalizer, "REQUIRE_FFMPEG", False),
                        mock.patch.dict(os.environ, {}, clear=False)):
            patcher.start()
            self.addCleanup(patcher.stop)
        os.environ.pop("PWR_MAX_ANALYSIS_SECONDS", None)

    def use_pose(self, landmarks):
        def open_pose(**kwargs):
            self.poses_opened += 1
            return FakePose(landmarks)

        patcher = mock.patch.object(mp.solutions.pose, "Pose", open_pose)
        patcher.start()
        self.addCleanup(patcher.stop)

    def manual_clock(self):
        """Monotonic clock that only moves when a test advances `clock.now`."""
        clock = SimpleNamespace(now=0.0)
        patcher = mock.patch("services.analysis_limits._now", side_effect=lambda: clock.now)
        patcher.start()
        self.addCleanup(patcher.stop)
        return clock

    def with_ffmpeg(self, run):
        for patcher in (mock.patch.object(video_normalizer, "ffmpeg_available", return_value=True),
                        mock.patch.object(video_normalizer.subprocess, "run", side_effect=run)):
            patcher.start()
            self.addCleanup(patcher.stop)

    def clock(self, step):
        """Monotonic clock advancing `step` seconds on every reading."""
        patcher = mock.patch("services.analysis_limits._now", side_effect=itertools.count(0, step))
        patcher.start()
        self.addCleanup(patcher.stop)

    def payload(self, exercise="SQUAT"):
        return {"sessionId": 7, "videoFilePath": self.video, "exerciseType": exercise, "weightKg": 100}

    def assert_rejected(self, exercise, code, message):
        with self.assertLogs(main.logger, "WARNING"):
            status, body = call_analyze(self.payload(exercise))
        self.assertEqual(status, 422)
        self.assertEqual(body, {"detail": {"code": code, "message": message}})
        self.assertEqual(sorted(os.listdir(self.tmp)), ["a.mp4"])


class NoPersonDetectedTest(AnalyzeEndpointTestBase):

    def test_squat_without_any_pose_is_rejected_and_leaves_only_the_original(self):
        write_video(self.video, frames=5)
        self.use_pose(None)
        self.assert_rejected("SQUAT", "NO_PERSON_DETECTED", "No se detecta a la persona en el vídeo")

    def test_jump_without_any_pose_is_rejected_and_leaves_only_the_original(self):
        write_video(self.video, frames=5)
        self.use_pose(None)
        self.assert_rejected("VERTICAL_JUMP", "NO_PERSON_DETECTED", "No se detecta a la persona en el vídeo")


class AnalysisTimeoutTest(AnalyzeEndpointTestBase):

    def test_squat_frame_loop_stops_at_the_configured_limit(self):
        write_video(self.video, frames=10)
        self.use_pose(standing_landmarks())
        os.environ["PWR_MAX_ANALYSIS_SECONDS"] = "5"
        self.clock(3)
        self.assert_rejected("SQUAT", "ANALYSIS_TIMEOUT", "El análisis superó el límite de 5 s")

    def test_jump_frame_loop_stops_at_the_configured_limit(self):
        write_video(self.video, frames=10)
        self.use_pose(standing_landmarks())
        os.environ["PWR_MAX_ANALYSIS_SECONDS"] = "5"
        self.clock(3)
        self.assert_rejected("VERTICAL_JUMP", "ANALYSIS_TIMEOUT", "El análisis superó el límite de 5 s")

    def test_default_limit_is_600_seconds(self):
        write_video(self.video, frames=10)
        self.use_pose(standing_landmarks())
        self.clock(100)
        self.assert_rejected("SQUAT", "ANALYSIS_TIMEOUT", "El análisis superó el límite de 600 s")

    def test_analysis_within_the_default_limit_finishes(self):
        write_video(self.video, frames=5)
        self.use_pose(standing_landmarks())
        # Readings: start 0, before opening the pose model 100, frames 200..600.
        # The last one at 600 s: reaching the limit is not passing it
        self.clock(100)
        status, body = call_analyze(self.payload())
        self.assertEqual(status, 200)
        self.assertEqual(body["totalReps"], 0)
        self.assertEqual(sorted(os.listdir(self.tmp)), ["a.mp4"])


class VideoUnreadableTest(AnalyzeEndpointTestBase):

    def test_file_opencv_cannot_open_is_rejected(self):
        Path(self.video).write_bytes(b"not a video")
        self.use_pose(None)
        self.assert_rejected("SQUAT", "VIDEO_UNREADABLE", "No se pudo leer el vídeo")

    def test_jump_file_opencv_cannot_open_is_rejected(self):
        Path(self.video).write_bytes(b"not a video")
        self.use_pose(None)
        self.assert_rejected("VERTICAL_JUMP", "VIDEO_UNREADABLE", "No se pudo leer el vídeo")

    def test_ffmpeg_conversion_failure_is_rejected(self):
        write_video(self.video, frames=5)
        self.use_pose(standing_landmarks())

        def run(command, **kwargs):
            if command[0] == "ffprobe":
                return SimpleNamespace(stdout=json.dumps({"streams": [{"avg_frame_rate": "30/1"}],
                                                          "format": {"duration": "1"}}))
            raise subprocess.CalledProcessError(1, command, stderr=f"{self.video}: Invalid data found")

        self.with_ffmpeg(run)
        self.assert_rejected("SQUAT", "VIDEO_UNREADABLE", "No se pudo leer el vídeo")

    def test_ffprobe_timeout_is_rejected(self):
        write_video(self.video, frames=5)
        self.use_pose(standing_landmarks())

        def run(command, **kwargs):
            raise subprocess.TimeoutExpired(command, 300)

        self.with_ffmpeg(run)
        self.assert_rejected("VERTICAL_JUMP", "VIDEO_UNREADABLE", "No se pudo leer el vídeo")

    def test_ffprobe_rejections_keep_their_codes(self):
        write_video(self.video, frames=5)
        self.use_pose(standing_landmarks())
        probes = iter([{"streams": [], "format": {"duration": "3"}},
                       {"streams": [{"avg_frame_rate": "30/1"}], "format": {"duration": "75.2"}}])

        def run(command, **kwargs):
            return SimpleNamespace(stdout=json.dumps(next(probes)))

        self.with_ffmpeg(run)
        self.assert_rejected("SQUAT", "NO_VIDEO_TRACK", "El archivo no contiene vídeo")
        self.assert_rejected("SQUAT", "VIDEO_TOO_LONG", "El vídeo dura 75 s; el máximo es 60 s")


class UnexpectedFailureTest(AnalyzeEndpointTestBase):

    def test_unexpected_error_in_the_frame_loop_stays_500_and_leaves_only_the_original(self):
        write_video(self.video, frames=5)
        self.use_pose(standing_landmarks())
        with mock.patch("services.squat_analyzer.summarize", side_effect=ZeroDivisionError("boom")), \
                self.assertLogs(main.logger, "ERROR"):
            status, body = call_analyze(self.payload())
        self.assertEqual(status, 500)
        self.assertEqual(body, {"detail": "Analysis failed"})
        self.assertEqual(sorted(os.listdir(self.tmp)), ["a.mp4"])

    def test_unexpected_jump_error_stays_500_and_leaves_only_the_original(self):
        write_video(self.video, frames=5)
        self.use_pose(standing_landmarks())
        with mock.patch("services.jump_analyzer.analyze_jumps", side_effect=ZeroDivisionError("boom")), \
                self.assertLogs(main.logger, "ERROR"):
            status, body = call_analyze(self.payload("VERTICAL_JUMP"))
        self.assertEqual(status, 500)
        self.assertEqual(body, {"detail": "Analysis failed"})
        self.assertEqual(sorted(os.listdir(self.tmp)), ["a.mp4"])


class SuccessfulAnalysisPreservedTest(AnalyzeEndpointTestBase):

    def test_squat_with_a_detected_person_returns_metrics_without_an_annotated_video(self):
        write_video(self.video, frames=5)
        self.use_pose(standing_landmarks())
        status, body = call_analyze(self.payload())
        self.assertEqual(status, 200)
        self.assertEqual(body["sessionId"], 7)
        self.assertEqual(body["exerciseType"], "SQUAT")
        self.assertIsNone(body["processedVideoFilePath"])
        self.assertEqual((body["totalReps"], body["validReps"], body["reps"]), (0, 0, []))
        self.assertEqual(body["estimatedRM"], 100.0)
        self.assertEqual(body["fatigueIndex"], 0.0)
        self.assertEqual(sorted(os.listdir(self.tmp)), ["a.mp4"])

    def test_jump_with_a_detected_person_returns_metrics_without_an_annotated_video(self):
        write_video(self.video, frames=5)
        self.use_pose(standing_landmarks())
        status, body = call_analyze(self.payload("VERTICAL_JUMP"))
        self.assertEqual(status, 200)
        self.assertEqual(body["exerciseType"], "VERTICAL_JUMP")
        self.assertIsNone(body["processedVideoFilePath"])
        self.assertEqual((body["totalJumps"], body["jumps"]), (0, []))
        self.assertEqual(sorted(os.listdir(self.tmp)), ["a.mp4"])

    def test_normalized_analyses_leave_only_the_original(self):
        write_video(self.video, frames=5)
        self.use_pose(standing_landmarks())
        self.with_ffmpeg(fake_ffmpeg(SimpleNamespace(now=0.0)))
        for exercise in ("SQUAT", "VERTICAL_JUMP"):
            with self.subTest(exercise=exercise):
                status, body = call_analyze(self.payload(exercise))
                self.assertEqual(status, 200)
                self.assertIsNone(body["processedVideoFilePath"])
                self.assertEqual(sorted(os.listdir(self.tmp)), ["a.mp4"])


PROBE_OK = {"streams": [{"avg_frame_rate": "30/1"}], "format": {"duration": "1"}}


def fake_ffmpeg(clock, probe_seconds=0.0, probe_times_out=False, convert_seconds=0.0, convert_times_out=False,
                timeouts=None):
    """subprocess.run stand-in: each call spends its seconds on `clock`; a timed-out call spends its timeout."""
    timeouts = [] if timeouts is None else timeouts

    def run(command, **kwargs):
        timeouts.append((command[0], kwargs["timeout"]))
        if command[0] == "ffprobe":
            if probe_times_out:
                clock.now += kwargs["timeout"]
                raise subprocess.TimeoutExpired(command, kwargs["timeout"])
            clock.now += probe_seconds
            return SimpleNamespace(stdout=json.dumps(PROBE_OK))
        if convert_times_out:
            clock.now += kwargs["timeout"]
            raise subprocess.TimeoutExpired(command, kwargs["timeout"])
        clock.now += convert_seconds
        shutil.copyfile(command[command.index("-i") + 1], command[-1])
        return SimpleNamespace(stdout="")

    return run


class NormalizationDeadlineTest(AnalyzeEndpointTestBase):
    """PWR_MAX_ANALYSIS_SECONDS also bounds ffprobe/ffmpeg; running out of it there is ANALYSIS_TIMEOUT."""

    def setUp(self):
        super().setUp()
        write_video(self.video, frames=5)
        self.use_pose(standing_landmarks())
        self.fake_clock = self.manual_clock()
        self.timeouts = []

    def test_conversion_gets_only_the_remaining_budget_and_running_out_is_a_timeout(self):
        os.environ["PWR_MAX_ANALYSIS_SECONDS"] = "5"
        self.with_ffmpeg(fake_ffmpeg(self.fake_clock, probe_seconds=2, convert_times_out=True,
                                     timeouts=self.timeouts))
        self.assert_rejected("SQUAT", "ANALYSIS_TIMEOUT", "El análisis superó el límite de 5 s")
        self.assertEqual(self.timeouts, [("ffprobe", 5), ("ffmpeg", 3)])
        self.assertEqual(self.poses_opened, 0)

    def test_probe_running_out_of_budget_is_a_timeout(self):
        os.environ["PWR_MAX_ANALYSIS_SECONDS"] = "5"
        self.with_ffmpeg(fake_ffmpeg(self.fake_clock, probe_times_out=True, timeouts=self.timeouts))
        self.assert_rejected("VERTICAL_JUMP", "ANALYSIS_TIMEOUT", "El análisis superó el límite de 5 s")
        self.assertEqual(self.timeouts, [("ffprobe", 5)])
        self.assertEqual(self.poses_opened, 0)

    def test_no_conversion_starts_once_the_budget_is_spent(self):
        os.environ["PWR_MAX_ANALYSIS_SECONDS"] = "5"
        self.with_ffmpeg(fake_ffmpeg(self.fake_clock, probe_seconds=5, timeouts=self.timeouts))
        self.assert_rejected("SQUAT", "ANALYSIS_TIMEOUT", "El análisis superó el límite de 5 s")
        self.assertEqual(self.timeouts, [("ffprobe", 5)])
        self.assertEqual(self.poses_opened, 0)

    def test_ffmpeg_own_timeout_within_the_budget_stays_unreadable(self):
        # Default budget 600 s: ffmpeg keeps its own 300 s limit and hitting it is not the analysis budget
        self.with_ffmpeg(fake_ffmpeg(self.fake_clock, convert_times_out=True, timeouts=self.timeouts))
        self.assert_rejected("VERTICAL_JUMP", "VIDEO_UNREADABLE", "No se pudo leer el vídeo")
        self.assertEqual(self.timeouts, [("ffprobe", 300), ("ffmpeg", 300)])

    def test_ffmpeg_failure_with_budget_left_stays_unreadable(self):
        os.environ["PWR_MAX_ANALYSIS_SECONDS"] = "5"

        def run(command, **kwargs):
            self.fake_clock.now += 1
            if command[0] == "ffprobe":
                return SimpleNamespace(stdout=json.dumps(PROBE_OK))
            raise subprocess.CalledProcessError(1, command, stderr="Invalid data found")

        self.with_ffmpeg(run)
        self.assert_rejected("SQUAT", "VIDEO_UNREADABLE", "No se pudo leer el vídeo")

    def test_deadline_is_checked_before_opening_the_pose_model(self):
        os.environ["PWR_MAX_ANALYSIS_SECONDS"] = "5"
        self.with_ffmpeg(fake_ffmpeg(self.fake_clock, convert_seconds=6))
        for exercise in ("SQUAT", "VERTICAL_JUMP"):
            with self.subTest(exercise=exercise):
                self.fake_clock.now = 0.0
                self.assert_rejected(exercise, "ANALYSIS_TIMEOUT", "El análisis superó el límite de 5 s")
                self.assertEqual(self.poses_opened, 0)


class NormalizedVideoCodesTest(unittest.TestCase):
    """The public context manager raises the coded rejection; the message carries no internal paths."""

    def test_conversion_failure_is_video_unreadable(self):
        with mock.patch.object(video_normalizer, "ffmpeg_available", return_value=True), \
                mock.patch.object(video_normalizer, "_run",
                                  side_effect=RuntimeError("ffprobe falló: /videos/a.mov: Invalid data")), \
                self.assertLogs(video_normalizer.logger, "WARNING"):
            with self.assertRaises(VideoRejected) as ctx:
                with normalized_video("/videos/a.mov", max_seconds=60):
                    pass
        self.assertEqual(ctx.exception.code, "VIDEO_UNREADABLE")
        self.assertEqual(str(ctx.exception), "No se pudo leer el vídeo")


if __name__ == "__main__":
    unittest.main()
