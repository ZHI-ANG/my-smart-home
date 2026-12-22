import math
import unittest


def db_to_pa_pct(db: int) -> int:
    return max(0, min(200, int(round(100.0 * (10.0 ** (float(db) / 60.0))))))


def linear_db_ui_to_hw(ui: float, min_db: float, max_db: float, hw_cap: int = 100) -> int:
    ui = max(0.0, min(100.0, float(ui)))
    if ui <= 0.0:
        return 0
    db = min_db + (max_db - min_db) * (ui / 100.0)
    return max(1, min(hw_cap, int(round(100.0 * (10.0 ** (db / 60.0))))))


def linear_db_hw_to_ui(hw: float, min_db: float, max_db: float) -> int:
    hw = max(0.0, float(hw))
    if hw <= 0.0:
        return 0
    db = 60.0 * math.log10(hw / 100.0)
    if db <= min_db:
        return 1
    if db >= max_db:
        return 100
    return int(round(100.0 * (db - min_db) / (max_db - min_db)))


def slug_to_mac(slug: str) -> str:
    slug = slug.strip().lower()
    assert len(slug) == 12
    return ":".join(slug[i:i + 2].upper() for i in range(0, 12, 2))


class TestAudioHubCurves(unittest.TestCase):
    def test_bt_curve_monotonic_and_roundtrip(self):
        self.assertEqual(linear_db_ui_to_hw(0, -36.0, -6.0, 80), 0)
        prev = -1
        for ui in range(1, 101, 5):
            hw = linear_db_ui_to_hw(ui, -36.0, -6.0, 80)
            self.assertGreaterEqual(hw, prev)
            prev = hw
        for ui in (10, 25, 50, 75, 100):
            rt = linear_db_hw_to_ui(linear_db_ui_to_hw(ui, -36.0, -6.0, 80), -36.0, -6.0)
            self.assertLessEqual(abs(rt - ui), 2)

    def test_aux_curve_50pct_is_minus_18db(self):
        self.assertEqual(linear_db_ui_to_hw(0, -36.0, 0.0, 100), 0)
        self.assertEqual(linear_db_ui_to_hw(100, -36.0, 0.0, 100), 100)
        self.assertIn(linear_db_ui_to_hw(50, -36.0, 0.0, 100), (49, 50, 51))
        for ui in (10, 30, 50, 80, 100):
            rt = linear_db_hw_to_ui(linear_db_ui_to_hw(ui, -36.0, 0.0, 100), -36.0, 0.0)
            self.assertLessEqual(abs(rt - ui), 2)

    def test_input_gain_db_to_pa_pct(self):
        self.assertEqual(db_to_pa_pct(0), 100)
        self.assertGreater(db_to_pa_pct(12), 150)
        self.assertLess(db_to_pa_pct(-24), 50)

    def test_slug_to_mac(self):
        self.assertEqual(slug_to_mac("aabbccddeeff"), "AA:BB:CC:DD:EE:FF")


if __name__ == "__main__":
    unittest.main()
