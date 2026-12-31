import copy
import unittest

from scripts.refresh_models import refresh


class RefreshTests(unittest.TestCase):
    def setUp(self):
        self.data = {"models": [{
            "repo": "owner/model", "baseRepo": "owner/base",
            "lastVerified": "old", "downloads": 1,
            "benchmark": {"name": "BBH", "score": 1, "source": "old"},
            "variants": [{"files": [{"name": "one.gguf", "bytes": 1},
                                     {"name": "two.gguf", "bytes": 2}]}],
        }]}

    def fetch(self, url):
        if "/api/models/" in url:
            return {"downloads": 42, "siblings": [
                {"rfilename": "one.gguf", "size": 100},
                {"rfilename": "two.gguf", "size": 200}]}
        if "/tree/" in url:
            return [{"type": "file", "path": "owner/base/results_2024-01-01T00-00-00.000000.json"},
                    {"type": "file", "path": "owner/base/results_2025-01-01T00-00-00.000000.json"}]
        self.assertIn("2025-01-01", url)
        return {"results": {"leaderboard_bbh": {"acc_norm,none": 0.52}}}

    def test_refresh_updates_all_files_and_latest_benchmark(self):
        updated = refresh(self.data, "2027-01-01", self.fetch)["models"][0]
        self.assertEqual([f["bytes"] for f in updated["variants"][0]["files"]], [100, 200])
        self.assertEqual(updated["benchmark"]["score"], 52)
        self.assertIn("2025-01-01", updated["benchmark"]["source"])
        self.assertEqual((updated["downloads"], updated["lastVerified"]), (42, "2027-01-01"))
        self.assertEqual(self.data["models"][0]["downloads"], 1)

    def test_missing_size_fails_without_mutating_input(self):
        original = copy.deepcopy(self.data)
        def missing(url):
            return {"downloads": 42, "siblings": []}
        with self.assertRaises(ValueError):
            refresh(self.data, "2027-01-01", missing)
        self.assertEqual(self.data, original)

    def test_unscored_model_does_not_query_leaderboard(self):
        self.data["models"][0]["benchmark"] = None
        def model_only(url):
            self.assertIn("/api/models/", url)
            return self.fetch(url)
        self.assertIsNone(refresh(self.data, "2027-01-01", model_only)["models"][0]["benchmark"])


if __name__ == "__main__":
    unittest.main()
