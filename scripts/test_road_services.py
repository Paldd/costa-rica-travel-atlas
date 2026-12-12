"""Keep road waypoints optional, unambiguous and tied to a verified source."""
import unittest

from road_services import attach_services, project


class RoadServicesTest(unittest.TestCase):
    def setUp(self):
        self.row = dict(id="market-1", kind="market", name="Shop", osm="way/1",
                        lat="10.001", lon="-84.005", source="site", checked="2026-12-12",
                        code="-", visit="-", diesel="-")
        self.segment = dict(source="drive-osrm-fossgis", coords=[[10, -84], [10, -84.01]])
        self.lines = {"out": self.segment}
        self.links = [{"segment": "out", "service": "market-1"}]

    def attach(self):
        attach_services(self.lines, {"site": {}}, [self.row], self.links)

    def test_projection_clamps_to_ends_and_ignores_duplicate_nodes(self):
        origin, end = self.segment["coords"]
        self.assertEqual(project(origin, [origin, origin, end]), (0, 0))
        offset, distance = project([10, -84.011], [origin, end])
        self.assertAlmostEqual(offset, 110, delta=1)
        self.assertAlmostEqual(distance, 1.096, delta=0.001)

    def test_return_has_its_own_distance(self):
        self.row["lon"] = "-84.002"
        self.lines["back"] = {**self.segment, "coords": self.segment["coords"][::-1]}
        self.links.append({"segment": "back", "service": "market-1"})
        self.attach()
        self.assertEqual([leg["services"][0]["km"] for leg in self.lines.values()], [0.2, 0.9])
        self.assertEqual(self.segment["services"][0]["offset"], 111)

    def test_rejects_unsupported_sites(self):
        for change in ({"lat": "10.004"}, {"source": "missing"}, {"kind": "spring"},
                       {"osm": "way/1<script>"}, {"kind": "fuel"}):
            original = self.row
            self.row = {**original, **change}
            with self.subTest(change=change), self.assertRaises(ValueError):
                self.attach()
            self.row = original

    def test_rejects_unlinked_duplicate_or_non_driving_leg(self):
        for legs in ([], self.links * 2, [{"segment": "other", "service": "market-1"}]):
            self.links = legs
            with self.assertRaises(ValueError):
                self.attach()
        self.links = [{"segment": "out", "service": "market-1"}]
        self.segment["water"] = True
        with self.assertRaises(ValueError):
            self.attach()


if __name__ == "__main__":
    unittest.main()
