import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "app"))

from fastapi import HTTPException  # noqa: E402

import main  # noqa: E402
from models import PythonAnalysisRequest  # noqa: E402
from services.video_normalizer import VideoRejected  # noqa: E402


def _request():
    return PythonAnalysisRequest(sessionId=1, videoFilePath="/videos/a.mp4", exerciseType="SQUAT", weightKg=100)


class AnalyzeErrorsTest(unittest.TestCase):

    def test_internal_error_detail_hides_ffmpeg_output_and_paths(self):
        error = RuntimeError("ffmpeg falló: /videos/a.mov: Invalid data found when processing input")
        with mock.patch.object(main, "SquatAnalyzer") as analyzer, self.assertLogs(main.logger, "ERROR"):
            analyzer.return_value.analyze.side_effect = error
            with self.assertRaises(HTTPException) as ctx:
                main.analyze_video(_request())
        self.assertEqual(ctx.exception.status_code, 500)
        self.assertEqual(ctx.exception.detail, "Analysis failed")

    def test_rejected_video_returns_its_code_and_user_facing_message(self):
        with mock.patch.object(main, "SquatAnalyzer") as analyzer, self.assertLogs(main.logger, "WARNING"):
            analyzer.return_value.analyze.side_effect = VideoRejected("NO_VIDEO_TRACK", "El archivo no contiene vídeo")
            with self.assertRaises(HTTPException) as ctx:
                main.analyze_video(_request())
        self.assertEqual(ctx.exception.status_code, 422)
        self.assertEqual(ctx.exception.detail, {"code": "NO_VIDEO_TRACK", "message": "El archivo no contiene vídeo"})


class SquatRequestTest(unittest.TestCase):

    def test_height_reaches_the_squat_analyzer(self):
        request = PythonAnalysisRequest(sessionId=1, videoFilePath="/videos/a.mp4", exerciseType="SQUAT",
                                        weightKg=190, heightCm=178)
        with mock.patch.object(main, "SquatAnalyzer") as analyzer:
            analyzer.return_value.analyze.return_value.validReps = 2
            analyzer.return_value.analyze.return_value.totalReps = 2
            main.analyze_video(request)
        analyzer.assert_called_once_with(session_id=1, video_path="/videos/a.mp4", weight_kg=190, height_cm=178)


if __name__ == "__main__":
    unittest.main()
