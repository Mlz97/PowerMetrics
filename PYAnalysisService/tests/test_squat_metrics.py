import math
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "app"))

from services.squat_metrics import (  # noqa: E402
    SideSelector,
    SquatRepCounter,
    SquatSample,
    aspect_corrected,
    concentric_velocity_ms,
    joint_angle,
    summarize,
)

FPS = 60.0
LEG_PX = 400.0
HEIGHT_CM = 175.0
# meters_per_pixel(400, 175) = 1.75 * 0.491 / 400
SCALE = 1.75 * 0.491 / LEG_PX


def rotate_y(point, degrees):
    """Rotates a 3D point around the vertical (y) axis."""
    x, y, z = point
    r = math.radians(degrees)
    return (x * math.cos(r) + z * math.sin(r), y, -x * math.sin(r) + z * math.cos(r))


class JointAngleTest(unittest.TestCase):

    def test_right_angle_in_3d(self):
        self.assertAlmostEqual(joint_angle((0, -1, 0), (0, 0, 0), (0, 0, 1)), 90.0)

    def test_straight_leg_is_180(self):
        self.assertAlmostEqual(joint_angle((0, -0.4, 0.1), (0, 0, 0.1), (0, 0.4, 0.1)), 180.0)

    def test_2d_points_are_supported(self):
        self.assertAlmostEqual(joint_angle((0, 1), (0, 0), (1, 0)), 90.0)

    def test_same_pose_rotated_45_degrees_keeps_knee_angle(self):
        # Seated-ish leg: thigh forward, shin down and slightly back
        hip, knee, ankle = (0.0, 0.0, 0.0), (0.0, 0.05, 0.40), (0.0, 0.45, 0.30)
        side_on = joint_angle(hip, knee, ankle)
        at_45 = joint_angle(*(rotate_y(p, 45) for p in (hip, knee, ankle)))
        self.assertAlmostEqual(side_on, at_45, places=6)

    def test_degenerate_points_do_not_crash(self):
        self.assertEqual(joint_angle((0, 0, 0), (0, 0, 0), (1, 0, 0)), 180.0)

    def test_aspect_correction_uses_pixels(self):
        # In a 478x850 portrait frame normalized (0.5, 0.5) is (239, 425) px
        self.assertEqual(aspect_corrected((0.5, 0.5), 478, 850), (239.0, 425.0))

    def test_aspect_correction_changes_normalized_angle(self):
        # 45 degrees in normalized coords is not 45 degrees in a 478x850 frame
        a, b, c = (1.0, 0.0), (0.0, 0.0), (1.0, 1.0)
        corrected = joint_angle(*(aspect_corrected(p, 478, 850) for p in (a, b, c)))
        self.assertAlmostEqual(corrected, math.degrees(math.atan2(850, 478)), places=6)


class SideSelectorTest(unittest.TestCase):

    def test_first_frame_picks_most_visible_side(self):
        self.assertEqual(SideSelector().update(left=0.6, right=0.9), "RIGHT")

    def test_small_visibility_changes_do_not_flip_side(self):
        selector = SideSelector(margin=0.15)
        selector.update(left=0.9, right=0.8)
        sides = [selector.update(left=l, right=r) for l, r in [(0.8, 0.9), (0.85, 0.95), (0.7, 0.8)]]
        self.assertEqual(sides, ["LEFT", "LEFT", "LEFT"])

    def test_clearly_better_side_takes_over(self):
        selector = SideSelector(margin=0.15)
        selector.update(left=0.9, right=0.5)
        self.assertEqual(selector.update(left=0.4, right=0.9), "RIGHT")
        self.assertEqual(selector.update(left=0.8, right=0.75), "RIGHT")


def frames(knee_angles, start=0, hip_below_from=None, shoulder_y=None, hip_angle=None):
    """Synthetic samples. hip_below_from: knee angle under which the hip is below the knee."""
    samples = []
    for i, angle in enumerate(knee_angles):
        below = hip_below_from is not None and angle < hip_below_from
        samples.append(SquatSample(
            frame_index=start + i,
            knee_angle=angle,
            hip_angle=hip_angle if hip_angle is not None else angle,
            hip_y=0.5 if below else 0.3,
            knee_y=0.4,
            shoulder_y_px=shoulder_y[i] if shoulder_y else None,
            leg_length_px=LEG_PX if angle > 160 else None,
        ))
    return samples


def ramp(start, end, n):
    return [start + (end - start) * i / (n - 1) for i in range(n)]


def squat(bottom, descent=20, ascent=30, stand=10):
    return [175.0] * stand + ramp(170, bottom, descent) + ramp(bottom, 175, ascent) + [175.0] * stand


def run(samples, height_cm=None):
    counter = SquatRepCounter(fps=FPS, height_cm=height_cm)
    finished = [counter.update(s) for s in samples] + [counter.finish()]
    return counter, [r for r in finished if r is not None]


class RepCountingTest(unittest.TestCase):

    def test_deep_and_shallow_reps_are_counted_with_validity(self):
        angles = squat(60) + squat(120, ascent=80)  # first breaks parallel, second does not
        counter, finished = run(frames(angles, hip_below_from=90))
        self.assertEqual(counter.rep_count, 2)
        self.assertEqual(counter.valid_reps, 1)
        self.assertEqual([r.valid for r in counter.reps], [True, False])
        self.assertEqual([r.repNumber for r in finished], [1, 2])
        self.assertAlmostEqual(counter.reps[0].minKneeAngle, 60.0)
        self.assertAlmostEqual(counter.reps[1].minKneeAngle, 120.0)

    def test_min_hip_angle_is_tracked(self):
        counter, _ = run(frames(squat(70), hip_angle=80.0))
        self.assertAlmostEqual(counter.reps[0].minHipAngle, 80.0)

    def test_state_machine_states(self):
        counter = SquatRepCounter(fps=FPS)
        states = []
        for s in frames(squat(60)):
            counter.update(s)
            states.append(counter.state)
        self.assertEqual(states[0], "STANDING")
        self.assertIn("DESCENDING", states)
        self.assertIn("ASCENDING", states)
        self.assertEqual(states[-1], "STANDING")

    def test_ascent_shorter_than_quarter_second_is_not_counted(self):
        # 0.25 s at 60 fps = 15 frames; this ascent only spends a few frames under 150
        angles = [175.0] * 5 + ramp(170, 60, 20) + [100.0, 140.0, 165.0, 175.0]
        counter, finished = run(frames(angles, hip_below_from=90))
        self.assertEqual(counter.rep_count, 0)
        self.assertEqual(finished, [])

    def test_aborted_rep_does_not_leak_into_next_rep(self):
        angles = [175.0] * 5 + ramp(170, 60, 20) + [100.0, 140.0, 165.0, 175.0] + squat(120, ascent=80)
        counter, _ = run(frames(angles, hip_below_from=90))
        self.assertEqual(counter.rep_count, 1)
        self.assertFalse(counter.reps[0].valid)
        self.assertAlmostEqual(counter.reps[0].minKneeAngle, 120.0)

    def test_depth_requires_two_consecutive_frames(self):
        angles = squat(60)
        samples = frames(angles)
        bottom = angles.index(60.0)
        # Only the bottom frame shows the hip below the knee: jitter, not depth
        samples[bottom] = SquatSample(**{**vars(samples[bottom]), "hip_y": 0.5})
        counter, _ = run(samples)
        self.assertFalse(counter.reps[0].valid)
        samples[bottom + 1] = SquatSample(**{**vars(samples[bottom + 1]), "hip_y": 0.5})
        counter, _ = run(samples)
        self.assertTrue(counter.reps[0].valid)


def squat_with_bar(bottom_angle=60, descent=20, ascent=30, stand=10, top=300.0, depth_px=200.0):
    """Knee angles plus a shoulder that drops depth_px and rises back during the ascent."""
    angles = squat(bottom_angle, descent, ascent, stand)
    shoulder = ([top] * stand + ramp(top, top + depth_px, descent)
                + ramp(top + depth_px, top, ascent) + [top] * stand)
    return angles, shoulder


class VelocityTest(unittest.TestCase):

    def test_velocity_math_with_known_scale(self):
        # 200 px at 0.002 m/px risen in 30 frames at 60 fps = 0.4 m / 0.5 s
        self.assertAlmostEqual(concentric_velocity_ms(200.0, 30, 60.0, 0.002), 0.8)

    def test_velocity_is_none_without_scale_or_time(self):
        self.assertIsNone(concentric_velocity_ms(200.0, 30, 60.0, None))
        self.assertIsNone(concentric_velocity_ms(200.0, 0, 60.0, 0.002))

    def test_rep_velocity_covers_whole_rise_from_bottom_to_lockout(self):
        angles, shoulder = squat_with_bar()
        counter, _ = run(frames(angles, hip_below_from=90, shoulder_y=shoulder), height_cm=HEIGHT_CM)
        # Bottom at frame 29, back on top at frame 59: 200 px in 30 frames, even though the
        # knee passes 160 (rep end) at frame 56, before the shoulder reaches the top
        expected = 200.0 * SCALE / (30 / FPS)
        self.assertAlmostEqual(counter.reps[0].concentricVelocity, expected, places=6)

    def test_velocity_is_none_without_height(self):
        angles, shoulder = squat_with_bar()
        counter, _ = run(frames(angles, hip_below_from=90, shoulder_y=shoulder))
        self.assertIsNone(counter.reps[0].concentricVelocity)

    def test_shallow_dip_before_the_first_rep_is_ignored(self):
        # Unrack/walkout: knee bends to 125 but the bar only drops 40 px (0.1 leg)
        dip_angles, dip_bar = squat_with_bar(bottom_angle=125, ascent=80, depth_px=40.0)
        rep_angles, rep_bar = squat_with_bar()
        counter, finished = run(frames(dip_angles + rep_angles, hip_below_from=90,
                                       shoulder_y=dip_bar + rep_bar), height_cm=HEIGHT_CM)
        self.assertEqual(counter.rep_count, 1)
        self.assertEqual(counter.valid_reps, 1)
        self.assertEqual([r.repNumber for r in finished], [1])
        self.assertAlmostEqual(counter.reps[0].minKneeAngle, 60.0)

    def test_shallow_rep_with_enough_bar_drop_counts_as_invalid(self):
        # 0.2 leg = 80 px: a real half squat that does not break parallel
        angles, bar = squat_with_bar(bottom_angle=120, ascent=80, depth_px=80.0)
        counter, _ = run(frames(angles, hip_below_from=90, shoulder_y=bar), height_cm=HEIGHT_CM)
        self.assertEqual(counter.rep_count, 1)
        self.assertEqual(counter.valid_reps, 0)

    def test_velocity_is_none_without_shoulder_track(self):
        counter, _ = run(frames(squat(60), hip_below_from=90), height_cm=HEIGHT_CM)
        self.assertIsNone(counter.reps[0].concentricVelocity)


class SummaryTest(unittest.TestCase):

    def _two_reps(self, height_cm):
        a1, s1 = squat_with_bar(ascent=30)
        a2, s2 = squat_with_bar(ascent=60)
        samples = frames(a1 + a2, hip_below_from=90, shoulder_y=s1 + s2)
        counter, _ = run(samples, height_cm=height_cm)
        return counter

    def test_summary_in_meters_per_second(self):
        counter = self._two_reps(HEIGHT_CM)
        summary = summarize(counter, weight_kg=100.0)
        velocities = [r.concentricVelocity for r in counter.reps]
        self.assertAlmostEqual(summary.averageConcentricVelocity, sum(velocities) / 2)
        self.assertAlmostEqual(summary.estimatedRM, 100.0 * (1 + 0.0333 * 2))
        self.assertAlmostEqual(summary.fatigueIndex, 1 - velocities[1] / velocities[0])

    def test_summary_without_height_has_null_velocity_but_unit_free_fatigue(self):
        counter = self._two_reps(None)
        summary = summarize(counter, weight_kg=100.0)
        self.assertIsNone(summary.averageConcentricVelocity)
        self.assertTrue(all(r.concentricVelocity is None for r in counter.reps))
        # Same reps with height: the fatigue ratio does not depend on the scale
        with_height = summarize(self._two_reps(HEIGHT_CM), weight_kg=100.0)
        self.assertAlmostEqual(summary.fatigueIndex, with_height.fatigueIndex)
        self.assertGreater(summary.fatigueIndex, 0.0)

    def test_summary_without_reps_or_weight(self):
        summary = summarize(SquatRepCounter(fps=FPS), weight_kg=None)
        self.assertIsNone(summary.averageConcentricVelocity)
        self.assertIsNone(summary.estimatedRM)
        self.assertEqual(summary.fatigueIndex, 0.0)


if __name__ == "__main__":
    unittest.main()
