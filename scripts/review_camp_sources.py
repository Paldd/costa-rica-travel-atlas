"""Compare three public indexes with the atlas. Never fetch discovered URLs."""
import argparse
import csv
import json
import os
from collections import Counter
from datetime import date
from html.parser import HTMLParser
from pathlib import Path
import re
from urllib.parse import urljoin, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from xml.etree import ElementTree as ET

from editorial_urls import canonical

ROOT = Path(__file__).resolve().parents[1]
PAGES = {
    "Camping.cr": ("https://camping.cr/listing-sitemap.xml", "/listing/"),
    "Costa Rica Camping Guide": ("https://costaricacampsites.com/camp-sites-sitemap.xml", "/camp-sites/"),
    "YöKö": ("https://yokocr.com/camping", "/camping/"),
}
LIMIT = 4 * 1024 * 1024


class Anchors(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []

    def handle_starttag(self, tag, attrs):
        if tag == "a":
            self.links.append(dict(attrs).get("href") or "")


def urls(name, body):
    index, prefix = PAGES[name]
    if index.endswith(".xml"):
        if re.search(r"<!DOCTYPE|<!ENTITY", body, re.I):
            raise ValueError("Unexpected XML declarations")
        root = ET.fromstring(body)
        raw = [item.text for item in root.findall("./{*}url/{*}loc")]
    else:
        parser = Anchors()
        parser.feed(body)
        parser.close()
        raw = parser.links
    links = set()
    for ref in raw:
        if not ref or "\\" in ref or any(ch.isspace() for ch in ref):
            continue
        try:
            loc = urlsplit(urljoin(index, ref))
        except ValueError:
            continue
        if loc.scheme != "https" or loc.netloc.lower() != urlsplit(index).netloc:
            continue
        if re.fullmatch(prefix + r"[a-zA-Z0-9_-]+/?", loc.path):
            links.add(loc._replace(query="", fragment="", path=loc.path.rstrip("/")).geturl())
    if not links:
        raise ValueError("Empty or changed index")
    return sorted(links)


def decisions():
    result = {}
    with (ROOT / "data/camp-source-review.tsv").open(encoding="utf-8") as handle:
        for row in csv.DictReader(handle, delimiter="\t"):
            key = canonical(row["url"])
            date.fromisoformat(row["checked"])
            if key in result or row["decision"] not in {"equipment", "verify"} or not row["note"].strip():
                raise ValueError("Check camping review register")
            result[key] = row
    return result


def classify(url, known, reviewed):
    key = canonical(url)
    if key in known:
        return "listed", "", ""
    if key in reviewed:
        row = reviewed[key]
        return row["decision"], row["checked"], row["note"]
    return "new", "", ""


def fetch(url):
    # Only the fixed public index URLs above are fetched.
    opener = build_opener(HTTPRedirectHandlerDisabled)
    request = Request(url, headers={"User-Agent": "CostaRicaTravelAtlas/1.0 (+https://paldd.github.io/costa-rica-travel-atlas/)"})
    with opener.open(request, timeout=25) as response:
        raw = response.read(LIMIT + 1)
    if len(raw) > LIMIT:
        raise ValueError("Oversized index")
    return raw.decode("utf-8-sig")


class HTTPRedirectHandlerDisabled(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    atlas = json.loads((ROOT / "public/atlas.json").read_text(encoding="utf-8"))
    known = {canonical(source["url"]) for source in atlas["sources"].values()}
    reviewed = decisions()
    failures = []
    report = ["| Справочник | Ссылки | Уже в источниках | Новые | Уточнить | Снаряжение |",
              "|---|---:|---:|---:|---:|---:|"]
    with args.out.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle, delimiter="\t", lineterminator="\n")
        writer.writerow(["publisher", "url", "status", "reviewed", "note"])
        for name, (index, _) in PAGES.items():
            try:
                links = urls(name, fetch(index))
            except (OSError, ValueError, ET.ParseError) as error:
                failures.append(name)
                reason = getattr(error, "code", type(error).__name__)
                report.append(f"| {name} | Ошибка {reason} | — | — | — | — |")
                writer.writerow([name, index, "unavailable", "", reason])
                continue
            counts = Counter()
            for link in links:
                status, checked, note = classify(link, known, reviewed)
                writer.writerow([name, link, status, checked, note])
                counts[status] += 1
            report.append(f"| {name} | {len(links)} | {counts['listed']} | {counts['new']} | "
                          f"{counts['verify']} | {counts['equipment']} |")
    report += ["", "Сравниваются только адреса страниц. Новые места и условия стоянки проверяются вручную."]
    text = "\n".join(report) + "\n"
    print(text)
    if summary := os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(summary, "a", encoding="utf-8") as handle:
            handle.write(text)
    if failures:
        raise SystemExit("Unavailable indexes: " + ", ".join(failures))


if __name__ == "__main__":
    main()
