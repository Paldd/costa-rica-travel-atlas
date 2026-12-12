"""Offline regression checks for the public-post review."""

import io
import json
import sys
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest.mock import patch

import review_social_posts as review


class ReviewTest(unittest.TestCase):
    def test_local_day(self):
        self.assertEqual(review.publication_date("2026-12-01T01:37:12.000Z"), "2026-11-30")
        self.assertEqual(review.publication_date(1796089032), "2026-11-30")
        self.assertEqual(review.publication_date("2026-12-01"), "2026-12-01")
        self.assertIsNone(review.publication_date("not a date"))

    def test_collaboration_and_pagination(self):
        accounts = [p["url"] for p in review.read_json(review.DATA / "social-coverage.json")["profiles"]
                    if p["platform"] == "Instagram"]
        one, two, tagged = accounts[:3]
        def handle(account):
            return review.profile_key(account, "Instagram")

        shared = {"inputUrl": tagged, "ownerUsername": "outside_example",
                  "url": "https://www.instagram.com/p/Example1234/",
                  "coauthorProducers": [{"username": handle(one)}, {"username": handle(two)}],
                  "caption": "Playa Conchal @example", "timestamp": "2026-12-01T01:37:12Z"}
        repeat = {**shared, "url": "https://www.instagram.com/reel/Example1234/?ref=ignored"}
        solo = {**shared, "ownerUsername": handle(one), "coauthorProducers": [],
                "url": "https://www.instagram.com/p/Example5678/"}
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "posts.json"
            output = path.with_name("analysis.json")
            path.write_text(json.dumps([shared, repeat, solo]), encoding="utf-8")
            index = path.with_name("index.tsv")
            command = ["review", "--instagram", str(path), "--out", str(output),
                       "--link-index", str(index), "--expect-instagram"]
            with patch.object(sys, "argv", command + ["4"]), redirect_stderr(io.StringIO()):
                with self.assertRaises(SystemExit):
                    review.main()
            self.assertFalse(output.exists())
            self.assertFalse(index.exists())
            with patch.object(sys, "argv", command + ["3"]), redirect_stdout(io.StringIO()):
                review.main()
            report = review.read_json(output)
            links = index.read_text(encoding="utf-8")
        self.assertEqual(len(links.splitlines()), 3)  # Header and two distinct permalinks
        self.assertEqual(links.count("Example1234"), 1)
        self.assertIn("Example5678", links)
        self.assertIn(two, links)
        self.assertNotIn(tagged, links)
        self.assertNotIn("ref=ignored", links)
        self.assertNotIn(shared["caption"], links)
        self.assertEqual(report["datasetRows"], {"Instagram": 3})
        self.assertEqual(report["uniquePosts"], 2)
        self.assertEqual(report["coauthorOnly"], 1)
        self.assertEqual(report["distinctTexts"], 1)
        self.assertEqual(report["profiles"][one]["posts"], 2)
        self.assertEqual(report["profiles"][two]["coauthoredPosts"], 1)
        self.assertEqual(report["profiles"][tagged]["posts"], 0)
        self.assertNotIn(shared["caption"], json.dumps(report))


if __name__ == "__main__":
    unittest.main()
