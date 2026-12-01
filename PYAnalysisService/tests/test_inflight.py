"""A second POST /analyze for a session that is still being analysed reuses the running analysis.

After an API restart the backend requeues interrupted sessions while Python may still be analysing
them; two runs of the same file would fight over the same annotated output. Every wait has a
timeout so a regression fails instead of hanging the suite.
"""
import sys
import threading
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "app"))

import main  # noqa: E402
from services.inflight import InFlight  # noqa: E402
from services.video_normalizer import VideoRejected  # noqa: E402
from test_analysis_errors import call_analyze  # noqa: E402

WAIT = 10  # seconds; generous, only reached when something is broken


def run_in_thread(fn):
    """Starts fn in a daemon thread; returns (thread, result holder)."""
    box = {}

    def target():
        try:
            box["value"] = fn()
        except BaseException as e:  # noqa: BLE001 - the test inspects it
            box["error"] = e

    t = threading.Thread(target=target, daemon=True)
    t.start()
    return t, box


class InFlightTest(unittest.TestCase):
    def test_same_key_runs_once_and_both_get_the_result(self):
        flights = InFlight()
        started, release = threading.Event(), threading.Event()
        calls = []

        def work():
            calls.append(1)
            started.set()
            self.assertTrue(release.wait(WAIT))
            return "result"

        t1, box1 = run_in_thread(lambda: flights.run(7, work))
        self.assertTrue(started.wait(WAIT))
        t2, box2 = run_in_thread(lambda: flights.run(7, work))
        self.assertTrue(flights.waiting(7, timeout=WAIT), "second caller never started waiting")
        release.set()
        t1.join(WAIT)
        t2.join(WAIT)
        self.assertEqual(calls, [1])
        self.assertEqual(box1, {"value": "result"})
        self.assertEqual(box2, {"value": "result"})

    def test_same_key_shares_the_failure(self):
        flights = InFlight()
        started, release = threading.Event(), threading.Event()
        failure = ValueError("boom")

        def work():
            started.set()
            self.assertTrue(release.wait(WAIT))
            raise failure

        t1, box1 = run_in_thread(lambda: flights.run(7, work))
        self.assertTrue(started.wait(WAIT))
        t2, box2 = run_in_thread(lambda: flights.run(7, work))
        self.assertTrue(flights.waiting(7, timeout=WAIT))
        release.set()
        t1.join(WAIT)
        t2.join(WAIT)
        self.assertIs(box1["error"], failure)
        self.assertIs(box2["error"], failure)

    def test_key_runs_again_after_it_finished(self):
        flights = InFlight()
        calls = []
        self.assertEqual(flights.run(7, lambda: calls.append(1) or "a"), "a")
        self.assertEqual(flights.run(7, lambda: calls.append(2) or "b"), "b")
        self.assertEqual(calls, [1, 2])

    def test_key_runs_again_after_a_failure(self):
        flights = InFlight()
        with self.assertRaises(ValueError):
            flights.run(7, lambda: (_ for _ in ()).throw(ValueError("x")))
        self.assertEqual(flights.run(7, lambda: "ok"), "ok")

    def test_different_keys_run_concurrently(self):
        flights = InFlight()
        both_inside = threading.Barrier(2, timeout=WAIT)

        def work(name):
            both_inside.wait()  # raises BrokenBarrierError if the other key is blocked
            return name

        t1, box1 = run_in_thread(lambda: flights.run(1, lambda: work("one")))
        t2, box2 = run_in_thread(lambda: flights.run(2, lambda: work("two")))
        t1.join(WAIT)
        t2.join(WAIT)
        self.assertEqual(box1, {"value": "one"})
        self.assertEqual(box2, {"value": "two"})


class AnalyzeEndpointCoalescingTest(unittest.TestCase):
    """Through the ASGI app: the analyzer runs once and both requests get the same answer."""

    payload = {"sessionId": 54, "videoFilePath": "/videos/a.mp4", "exerciseType": "SQUAT",
               "weightKg": 190.0, "heightCm": 178.0}

    def _concurrent(self, analyze_side_effect):
        started, release = threading.Event(), threading.Event()
        calls = []

        def analyze(_self):
            calls.append(1)
            started.set()
            if not release.wait(WAIT):
                raise AssertionError("never released")
            return analyze_side_effect()

        with mock.patch.object(main.SquatAnalyzer, "analyze", analyze):
            t1, box1 = run_in_thread(lambda: call_analyze(self.payload))
            self.assertTrue(started.wait(WAIT))
            t2, box2 = run_in_thread(lambda: call_analyze(self.payload))
            self.assertTrue(main.in_flight.waiting(54, timeout=WAIT))
            release.set()
            t1.join(WAIT)
            t2.join(WAIT)
        return calls, box1, box2

    def test_coded_rejection_is_shared(self):
        def reject():
            raise VideoRejected("NO_PERSON_DETECTED", "No se detecta a la persona")

        calls, box1, box2 = self._concurrent(reject)
        self.assertEqual(calls, [1])
        expected = (422, {"detail": {"code": "NO_PERSON_DETECTED", "message": "No se detecta a la persona"}})
        self.assertEqual(box1, {"value": expected})
        self.assertEqual(box2, {"value": expected})

    def test_unexpected_failure_is_shared(self):
        def crash():
            raise RuntimeError("opencv out of memory")

        calls, box1, box2 = self._concurrent(crash)
        self.assertEqual(calls, [1])
        self.assertEqual(box1, {"value": (500, {"detail": "Analysis failed"})})
        self.assertEqual(box2, {"value": (500, {"detail": "Analysis failed"})})


if __name__ == "__main__":
    unittest.main()
