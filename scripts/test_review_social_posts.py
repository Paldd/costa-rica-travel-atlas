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
    def test_redacted_place_leads(self):
        from post_place_leads import PlaceLeads, write_leads
        post = {"places": []}
        receipt = ["Instagram", "D0123456789", "2026-12-12", "read", "-", "camping"]
        lookup = PlaceLeads([
            {"kind": "place", "id": "camp", "native": "Finca El Árbol · Dota"},
            {"kind": "trip", "id": "tour", "native": "Finca El Árbol · circuito"},
            {"kind": "trail", "id": "one", "native": "Cerro Sin Nombre · norte"},
            {"kind": "trail", "id": "two", "native": "Cerro Sin Nombre · sur"},
            {"kind": "place", "id": "agency", "native": "Costa Rica Mochilera · paseo"},
        ])
        for caption in ["Finca El Arbol!", "#FincaElÁrbol", "@finca_el.arbol", "FINCA—EL—ÁRBOL"]:
            self.assertEqual(lookup.matches(caption), ["camp"])
        self.assertEqual(lookup.matches("Finca el arbolito, Cerro Sin Nombre y Costa Rica Mochilera"), [])
        caption = "Camping en Finca El Árbol. Contacto @outside 123456789"
        row = lookup.candidate(post, receipt, caption)
        self.assertEqual(row[3:], ("card", "camp", "camping", "unconfirmed"))
        self.assertIsNone(lookup.candidate({"places": ["known"]}, receipt, caption))
        self.assertIsNone(lookup.candidate(post, [*receipt[:3], "unavailable", "-", "-"], None))
        self.assertEqual(lookup.candidate(post, receipt, "Catarata Los Girasoles")[3], "place")
        self.assertEqual(lookup.candidate(post, receipt, "camping a la vista")[3], "topic")
        self.assertIsNone(lookup.candidate(post, [*receipt[:5], "-"], "PLAYA DE"))
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / "queue.tsv"
            write_leads(path, [row])
            self.assertEqual(path.read_text().splitlines()[1].split("\t"), list(row))
            self.assertNotRegex(path.read_text(), "outside|Contacto|Árbol")

    def test_public_embed_evidence(self):
        from read_native_embeds import CaptionWidget
        from summarize_public_posts import summarize
        platform = "Facebook"
        profile = "https://www.facebook.com/profile.php?id=100000000000100"
        url = "https://www.facebook.com/reel/100020003000400/"
        post = {"url": url, "profiles": [profile]}
        widget = CaptionWidget(platform)
        widget.feed('<a href="/people/Page/100000000000100/?ref=embed_video" title="Page">Page</a>'
                    '<div data-testid="post_message">camping by the beach</div>')
        result = dict(widget.result(url), platform=platform, status="read", id="100020003000400", url=url)
        stamp = "2026-12-12"
        row = summarize(post, result, stamp)
        self.assertEqual(row[4], profile)
        self.assertNotIn("by the beach", repr(row))
        self.assertIn("beach", row[5])
        self.assertEqual(summarize(post, {**result, "owner": "other"}, stamp)[4], "-")
        self.assertEqual(summarize(post, {**result, "caption": "⛺️"}, stamp)[3:], ["symbols", "-", "-"])
        with self.assertRaises(ValueError):
            summarize(post, {**result, "id": "42"}, stamp)

    def test_rotating_public_queue(self):
        from datetime import date, timedelta
        from summarize_public_posts import scheduled
        posts = [{"url": f"example{i}"} for i in range(7)]
        day = date(2026, 12, 12)
        batches = [scheduled(posts, 3, day + timedelta(days=i)) for i in range(3)]
        self.assertEqual(sorted(len(batch) for batch in batches), [1, 3, 3])
        self.assertCountEqual(sum(batches, []), posts)
        self.assertEqual(batches[0], scheduled(posts, 3, day + timedelta(days=3)))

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
