"""Offline checks for official M6 selection and report accounting."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import official_m6  # noqa: E402
import merge_m6  # noqa: E402


class M6SelectionTests(unittest.TestCase):
    def test_selection_and_validation(self):
        self.assertEqual(official_m6.selected_ids(None, None), list(range(1, 26)))
        self.assertEqual(official_m6.selected_ids(None, 17), list(range(17, 26)))
        self.assertEqual(official_m6.selected_ids("4,5,13,15,20", None), [4, 5, 13, 15, 20])
        for ids, start in (("4,4", None), ("0", None), ("41", None),
                           ("4,x", None), ("4,,5", None), ("4", 1)):
            with self.subTest(ids=ids, start=start), self.assertRaises(ValueError):
                official_m6.selected_ids(ids, start)

    def test_subset_metrics_and_preserved_baseline(self):
        previous = official_m6.SELECTED[:]
        try:
            official_m6.SELECTED[:] = [4, 5, 13, 15, 20]
            result = official_m6.summary([{"status": "pass", "constraint_violations": [],
                "model_attempts": 0, "model_responses": 0, "tool_calls": 1, "latency_seconds": 1.0}])
            self.assertEqual((result["executed"], result["passed"], result["skipped"]), (1, 1, 4))
        finally:
            official_m6.SELECTED[:] = previous
        merged = merge_m6.merge(merge_m6.BASELINE)
        self.assertEqual((merged["baseline"]["executed"], merged["baseline"]["passed"],
                          merged["baseline"]["failed"]), (25, 20, 5))
        self.assertEqual(merged["baseline"]["task_success_percent"], 80.0)
        self.assertEqual([entry["status"] for entry in merged["attempt_history"]["17"]],
                         ["fail", "pass"])

    def test_multiple_retests_preserve_skips_timeouts_and_latest_executed(self):
        root = merge_m6.RESULTS
        first = root / "m6-retest.json"
        partial = merge_m6.merge((*merge_m6.BASELINE, first))
        self.assertEqual(partial["final"]["passed"], 21)
        self.assertEqual([entry["status"] for entry in partial["attempt_history"]["13"]],
                         ["fail", "skipped"])
        self.assertEqual(partial["retest"]["report"], "m6-retest.json")
        self.assertEqual(len(partial["retests"]), 1)
        paths = (*merge_m6.BASELINE, first, *(root / f"m6-retest-{number}.json"
                  for number in (13, 5, 15, 20)))
        merged = merge_m6.merge(paths)
        final = merged["final"]
        self.assertEqual((final["executed"], final["passed"], final["failed"], final["skipped"]),
                         (25, 22, 3, 0))
        self.assertEqual(final["task_success_percent"], 88.0)
        self.assertEqual(final["constraint_violations"], {})
        self.assertEqual(merged["adjusted_excluding_catalogue_limitations"]["passed"], 22)
        self.assertEqual(merged["adjusted_excluding_catalogue_limitations"]["executed"], 22)
        self.assertEqual(len(merged["retests"]), 5)
        self.assertEqual([entry["status"] for entry in merged["attempt_history"]["13"]],
                         ["fail", "skipped", "pass"])
        self.assertEqual(merged["attempt_history"]["5"][1]["failure_reasons"],
                         ["AssertionError", "MODEL_UNAVAILABLE"])
        self.assertEqual(merged["attempt_history"]["5"][1]["model_responses"], 0)
        self.assertTrue(merged["intent_13_diagnostic"]["latest_assertions_match_official_expected"])
        self.assertFalse(merged["intent_13_diagnostic"][
            "reported_pass_inconsistent_with_zero_option_diagnostic"])
        self.assertEqual(merged["intent_13_diagnostic"]["latest_recommendation_count"], 12)


if __name__ == "__main__":
    unittest.main()
