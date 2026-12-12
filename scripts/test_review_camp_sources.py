import unittest

from review_camp_sources import classify, decisions, urls


class CampReviewTest(unittest.TestCase):
    def test_sitemap(self):
        xml = """<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
        <url><loc>https://camping.cr/listing/rio-azul/</loc></url>
        <url><loc>https://camping.cr/listing/rio-azul?src=web</loc></url>
        <url><loc>https://camping.cr/listing/rio-azul/#gallery</loc></url>
        <url><loc>https://camping.cr/listing/</loc></url>
        <url><loc>https://camping.cr/store/camp</loc></url>
        <url><loc>https://example.org/listing/a</loc></url>
        <url><loc>https://camping.cr/listing/roof/other</loc></url>
        </urlset>"""
        self.assertEqual(urls("Camping.cr", xml), ["https://camping.cr/listing/rio-azul"])

    def test_links(self):
        html = """<a href='/camping/san-luis/'>A</a>
        <a href='//yokocr.com/camping/san-luis?x=1'>B</a>
        <a href='https://yokocr.com@other.net/camping/abc'>C</a>
        <a href='/camping/%0a'>D</a><a href='http://yokocr.com/camping/day'>E</a>"""
        self.assertEqual(urls("YöKö", html), ["https://yokocr.com/camping/san-luis"])

    def test_no_false_zeros(self):
        with self.assertRaises(ValueError):
            urls("YöKö", "<span>Login</span>")
        with self.assertRaises(ValueError):
            urls("Costa Rica Camping Guide", "<urlset/>")
        with self.assertRaises(ValueError):
            urls("Camping.cr", "<!DOCTYPE x><urlset/>")

    def test_matching(self):
        reviewed = decisions()
        url = "https://camping.cr/listing/oma-costa-rica"
        self.assertEqual(classify(url, set(), reviewed)[0], "equipment")
        self.assertEqual(classify(url + "/", {"camping.cr/listing/oma-costa-rica"}, reviewed)[0], "listed")
        self.assertEqual(classify("https://camping.cr/listing/new-place", set(), reviewed)[0], "new")


if __name__ == "__main__":
    unittest.main()
