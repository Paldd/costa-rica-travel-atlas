"""A successful redirect must not evict an earlier verified destination."""
import unittest

from review_publisher_archives import public_coverage, reviewed_history


class PublisherHistoryTest(unittest.TestCase):
    def test_redirect_preserves_old_date_and_only_counts_new_destination_once(self):
        url = "https://example.org/fishing/"
        final = "https://example.org/#experiences"
        checked = "2026-12-23"
        old = {"url": url, "checked": "2026-11-23", "title": "Old fishing page"}
        snapshot = {"bySource": {"site": {"pages": [old]}}}
        page = {"url": url, "finalUrl": final, "title": "Experiences", "checked": checked, "status": "read"}
        state = {"site": {"example.org/fishing": page, "example.org": dict(page, checked="2026-12-01")}}
        history = reviewed_history(state, {"site": []}, {"site": url}, snapshot)
        summary = dict(dayUtc=checked, archives=1, archivesRead=1, pagesChecked=1, pagesRead=1, pagesReadToDate=2)
        result = dict(sourceId="site", profiles=[], status="read", checked=[page], archive=url,
                      indexedPages=1, indexedPagesRead=1)
        receipt = public_coverage(summary, [result], history, "https://example.org/run", [])
        self.assertEqual(receipt["bySource"]["site"]["pages"], [
            {"url": final, "title": "Experiences", "checked": checked, "readThisRun": True}, old,
        ])
        self.assertEqual(state["site"]["example.org/fishing"]["finalUrl"], final)

    def test_no_foreign_or_removed_archive_history(self):
        foreign = {"url": "https://other.example.org/guide/", "title": "Other"}
        history = reviewed_history({}, {"site": []}, {"site": "https://example.org/"},
                                   {"bySource": {"site": {"pages": [foreign]}, "removed": {"pages": [foreign]}}})
        self.assertEqual(history, {"site": []})


if __name__ == "__main__":
    unittest.main()
