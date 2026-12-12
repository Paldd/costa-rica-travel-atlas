"""Check optional fuel and supply landmarks against the mapped driving leg."""

from collections import defaultdict
from datetime import date
from math import cos, hypot, isfinite, radians
import re


SERVICE_FIELDS = ("id", "kind", "name", "lat", "lon", "osm", "source", "checked", "code", "visit", "diesel")
LINK_FIELDS = ("segment", "service")
# Map separation, not road distance or a claim about the direction of access.
MAX_OFFSET = {"fuel": 220, "market": 350}


def project(point, coords):
    """Return (offset in metres, kilometres along the polyline) at closest approach."""
    lat, lon = point
    dx = 111320 * cos(radians(lat))
    dy = 110600
    travelled = 0.0
    closest = (float("inf"), 0.0)
    for (a, b), (c, d) in zip(coords, coords[1:]):
        x, y = (lon - b) * dx, (lat - a) * dy
        u, v = (d - b) * dx, (c - a) * dy
        length = hypot(u, v)
        if not length:
            continue
        t = min(1, max(0, (x * u + y * v) / (length * length)))
        closest = min(closest, (hypot(x - t * u, y - t * v), (travelled + t * length) / 1000))
        travelled += length
    return closest


def attach_services(lines, sources, rows, links):
    services = {}
    osm_ids = set()
    for row in rows:
        key, kind = row["id"], row["kind"]
        lat, lon = float(row["lat"]), float(row["lon"])
        checked = date.fromisoformat(row["checked"])
        if (key in services or not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", key)
                or kind not in MAX_OFFSET or not row["name"].strip()
                or not 8 <= lat <= 11.3 or not -86.1 <= lon <= -82.5
                or row["source"] not in sources or row["osm"] in osm_ids
                or not re.fullmatch(r"(?:node|way)/[1-9][0-9]*", row["osm"])):
            raise ValueError(f"Invalid or duplicate road service {key}")
        osm_ids.add(row["osm"])
        item = {field: row[field] for field in ("id", "kind", "name", "osm", "source", "checked")}
        item["coords"] = [lat, lon]
        if kind == "fuel":
            if (not re.fullmatch(r"ES [0-9]-[0-9]{2}-[0-9]{2}-[0-9]{2}", row["code"])
                    or date.fromisoformat(row["visit"]) > checked or row["diesel"] not in {"yes", "unknown"}):
                raise ValueError(f"Check the ARESEP record for {key}")
            item.update(code=row["code"], visit=row["visit"], diesel=row["diesel"] == "yes")
        elif any(row[field] != "-" for field in ("code", "visit", "diesel")):
            raise ValueError(f"Unexpected fuel fields for {key}")
        services[key] = item

    paired = set()
    matched = defaultdict(list)
    for link in links:
        key, ref = link["segment"], link["service"]
        line = lines.get(key, {})
        if (ref not in services or (key, ref) in paired or line.get("water")
                or line.get("source") != "drive-osrm-fossgis" or len(line.get("coords", [])) < 2):
            raise ValueError(f"Invalid driving segment or service {key}/{ref}")
        service = services[ref]
        offset, km = project(service["coords"], line["coords"])
        if not isfinite(offset) or offset > MAX_OFFSET[service["kind"]]:
            raise ValueError(f"Check distance to {ref} on {key}")
        matched[key].append({**service, "offset": round(offset), "km": round(km, 1)})
        paired.add((key, ref))
    unused = set(services) - {ref for _, ref in paired}
    if unused:
        raise ValueError(f"Unlinked road services: {sorted(unused)}")
    for key, stops in matched.items():
        lines[key]["services"] = sorted(stops, key=lambda item: item["km"])
