import math
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "app"))

from services.video_normalizer import (  # noqa: E402
    ProbeResult,
    VideoRejected,
    check_probe,
    fps_from_rate,
    normalize_command,
    normalized_path,
    parse_probe,
    playable_command,
    raw_path,
)

HAS_FFMPEG = shutil.which("ffmpeg") is not None and shutil.which("ffprobe") is not None


def scaled_size(command, width, height):
    """Evaluates the -vf scale expressions of a normalize command for a given input size."""
    scale = command[command.index("-vf") + 1]
    assert scale.startswith("scale='") and scale.endswith("'"), scale
    w_expr, h_expr = scale[len("scale='"):-1].split("':'")
    env = {"iw": width, "ih": height, "min": min, "max": max, "trunc": math.trunc}
    return eval(w_expr, {"__builtins__": {}}, env), eval(h_expr, {"__builtins__": {}}, env)


class FpsFromRateTest(unittest.TestCase):

    def test_fraction(self):
        self.assertAlmostEqual(fps_from_rate("60000/1001"), 59.94, places=2)

    def test_integer_fraction(self):
        self.assertEqual(fps_from_rate("30/1"), 30.0)

    def test_invalid_rates_are_none(self):
        for rate in ("0/0", "", None, "abc", "30/0"):
            with self.subTest(rate=rate):
                self.assertIsNone(fps_from_rate(rate))


class ParseProbeTest(unittest.TestCase):

    def test_prefers_average_frame_rate_for_variable_frame_rate_iphone_videos(self):
        probe = parse_probe({
            "streams": [{"avg_frame_rate": "59.94/1", "r_frame_rate": "600/1"}],
            "format": {"duration": "12.5"},
        })
        self.assertEqual(probe, ProbeResult(has_video=True, duration=12.5, fps=59.94))

    def test_falls_back_to_real_frame_rate(self):
        probe = parse_probe({
            "streams": [{"avg_frame_rate": "0/0", "r_frame_rate": "30/1"}],
            "format": {"duration": "3"},
        })
        self.assertEqual(probe.fps, 30.0)

    def test_without_video_stream(self):
        probe = parse_probe({"streams": [], "format": {"duration": "3"}})
        self.assertFalse(probe.has_video)

    def test_missing_duration(self):
        probe = parse_probe({"streams": [{"avg_frame_rate": "30/1"}], "format": {}})
        self.assertIsNone(probe.duration)


class CheckProbeTest(unittest.TestCase):

    def test_accepts_short_video(self):
        check_probe(ProbeResult(has_video=True, duration=20.0, fps=60.0), max_seconds=60)

    def test_rejects_file_without_video(self):
        with self.assertRaises(VideoRejected) as ctx:
            check_probe(ProbeResult(has_video=False, duration=5.0, fps=None), max_seconds=60)
        self.assertEqual(ctx.exception.code, "NO_VIDEO_TRACK")
        self.assertEqual(str(ctx.exception), "El archivo no contiene vídeo")

    def test_rejects_too_long_video(self):
        with self.assertRaises(VideoRejected) as ctx:
            check_probe(ProbeResult(has_video=True, duration=75.2, fps=30.0), max_seconds=60)
        self.assertEqual(ctx.exception.code, "VIDEO_TOO_LONG")
        self.assertEqual(str(ctx.exception), "El vídeo dura 75 s; el máximo es 60 s")


class CommandTest(unittest.TestCase):

    def test_normalize_command_converts_to_constant_frame_rate_h264_without_audio(self):
        command = normalize_command("/videos/a.mov", "/videos/a_normalized.mp4", fps=59.94, max_seconds=60)
        self.assertEqual(command[0], "ffmpeg")
        self.assertIn("-nostdin", command)
        self.assertEqual(command[command.index("-i") + 1], "/videos/a.mov")
        self.assertEqual(command[command.index("-c:v") + 1], "libx264")
        self.assertEqual(command[command.index("-pix_fmt") + 1], "yuv420p")
        self.assertEqual(command[command.index("-fps_mode") + 1], "cfr")
        self.assertEqual(command[command.index("-r") + 1], "59.940")
        self.assertIn("-an", command)
        # Files without a duration in the header pass ffprobe: ffmpeg still stops at the limit
        self.assertEqual(command[command.index("-t") + 1], "60")
        self.assertEqual(command[-1], "/videos/a_normalized.mp4")

    def test_duration_cap_never_uses_exponent_notation(self):
        command = normalize_command("/videos/a.mov", "/videos/a_normalized.mp4", fps=30.0, max_seconds=1e6)
        self.assertEqual(command[command.index("-t") + 1], "1000000")
        command = normalize_command("/videos/a.mov", "/videos/a_normalized.mp4", fps=30.0, max_seconds=90.5)
        self.assertEqual(command[command.index("-t") + 1], "90.5")

    def test_full_hd_videos_keep_their_size_in_both_orientations(self):
        command = normalize_command("/videos/a.mov", "/videos/a_normalized.mp4", fps=30.0, max_seconds=60)
        self.assertEqual(scaled_size(command, 1080, 1920), (1080, 1920))
        self.assertEqual(scaled_size(command, 1920, 1080), (1920, 1080))
        self.assertEqual(scaled_size(command, 320, 240), (320, 240))

    def test_4k_videos_are_scaled_down_to_full_hd_keeping_orientation(self):
        command = normalize_command("/videos/a.mov", "/videos/a_normalized.mp4", fps=30.0, max_seconds=60)
        self.assertEqual(scaled_size(command, 2160, 3840), (1080, 1920))
        self.assertEqual(scaled_size(command, 3840, 2160), (1920, 1080))

    def test_long_side_is_capped_for_very_tall_videos(self):
        command = normalize_command("/videos/a.mov", "/videos/a_normalized.mp4", fps=30.0, max_seconds=60)
        width, height = scaled_size(command, 1080, 8000)
        self.assertEqual(height, 1920)
        self.assertLessEqual(width, 1080)
        width, height = scaled_size(command, 8000, 1080)
        self.assertEqual(width, 1920)

    def test_sides_are_rounded_down_to_even_because_yuv420p_rejects_odd_sizes(self):
        command = normalize_command("/videos/a.mov", "/videos/a_normalized.mp4", fps=30.0, max_seconds=60)
        for size in ((1079, 1920), (1080, 1919), (1081, 8001), (333, 241)):
            with self.subTest(size=size):
                width, height = scaled_size(command, *size)
                self.assertEqual((width % 2, height % 2), (0, 0))

    def test_normalize_command_without_known_fps_keeps_source_timing(self):
        command = normalize_command("/videos/a.mov", "/videos/a_normalized.mp4", fps=None, max_seconds=60)
        self.assertNotIn("-r", command)

    def test_playable_command_uses_faststart_h264(self):
        command = playable_command("/videos/a_analyzed.raw.mp4", "/videos/a_analyzed.mp4")
        self.assertEqual(command[command.index("-c:v") + 1], "libx264")
        self.assertEqual(command[command.index("-movflags") + 1], "+faststart")
        self.assertEqual(command[-1], "/videos/a_analyzed.mp4")

    def test_normalized_path_never_overwrites_the_input(self):
        for source in ("/videos/a.mp4", "/videos/a.MOV", "/videos/a"):
            with self.subTest(source=source):
                output = normalized_path(source)
                self.assertNotEqual(output, source)
                self.assertTrue(output.endswith("_normalized.mp4"))

    def test_temporary_paths_are_unique_so_parallel_analyses_do_not_collide(self):
        self.assertNotEqual(normalized_path("/videos/a.mp4"), normalized_path("/videos/a.mp4"))
        self.assertNotEqual(raw_path("/videos/a_analyzed.mp4"), raw_path("/videos/a_analyzed.mp4"))
        self.assertTrue(raw_path("/videos/a_analyzed.mp4").endswith(".raw.mp4"))
        self.assertTrue(raw_path("/videos/a_analyzed.mp4").startswith("/videos/a_analyzed"))


class MakeBrowserPlayableTest(unittest.TestCase):

    def test_missing_annotated_video_is_not_an_error(self):
        from services import video_normalizer

        with mock.patch.object(video_normalizer, "ffmpeg_available", return_value=True):
            video_normalizer.make_browser_playable(os.path.join(tempfile.gettempdir(), "pwr-missing_analyzed.mp4"))

    def _assert_failure_keeps_original(self, error):
        from services import video_normalizer

        tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, tmp, ignore_errors=True)
        video = os.path.join(tmp, "a_analyzed.mp4")
        Path(video).write_bytes(b"mp4v")
        with mock.patch.object(video_normalizer, "ffmpeg_available", return_value=True), \
                mock.patch.object(video_normalizer, "_run", side_effect=error), \
                self.assertLogs(video_normalizer.logger, "ERROR"):
            video_normalizer.make_browser_playable(video)
        self.assertEqual(Path(video).read_bytes(), b"mp4v")
        self.assertEqual(os.listdir(tmp), ["a_analyzed.mp4"])

    def test_ffmpeg_failure_keeps_the_annotated_video(self):
        self._assert_failure_keeps_original(RuntimeError("ffmpeg falló"))

    def test_os_error_keeps_the_annotated_video(self):
        self._assert_failure_keeps_original(FileNotFoundError("ffmpeg"))


@unittest.skipUnless(HAS_FFMPEG, "ffmpeg/ffprobe not installed")
class NormalizeWithFfmpegTest(unittest.TestCase):

    def setUp(self):
        self.tmp = tempfile.mkdtemp()

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def _make_video(self, name, seconds, extra):
        path = os.path.join(self.tmp, name)
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"testsrc=size=320x240:rate=60:duration={seconds}",
             *extra, path],
            check=True)
        return path

    def test_hevc_mov_with_rotation_becomes_opencv_readable_h264(self):
        import cv2
        from services.video_normalizer import normalized_video

        source = self._make_video("iphone.mov", 2, ["-c:v", "libx265", "-tag:v", "hvc1",
                                                     "-metadata:s:v", "rotate=90"])
        with normalized_video(source, max_seconds=60) as normalized:
            cap = cv2.VideoCapture(normalized)
            self.assertTrue(cap.isOpened())
            self.assertAlmostEqual(cap.get(cv2.CAP_PROP_FPS), 60.0, places=0)
            ok, _ = cap.read()
            cap.release()
            self.assertTrue(ok)
        self.assertFalse(os.path.exists(normalized))

    def test_too_long_video_is_rejected(self):
        from services.video_normalizer import normalized_video

        source = self._make_video("long.mp4", 3, ["-c:v", "libx264"])
        with self.assertRaises(VideoRejected):
            with normalized_video(source, max_seconds=1):
                pass


if __name__ == "__main__":
    unittest.main()
