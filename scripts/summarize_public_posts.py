"""Turn fresh public caption widgets into a redacted editorial TSV for the atlas.

Only the post key, date, read outcome, topics and matching handles *already in
the ranking* leave the local review directory. Feed membership, mentions and
a successful HTTP response alone never prove authorship or readable text.
"""

import argparse
import csv
import json
import re
from datetime import date, datetime, timezone
from pathlib import Path

from build_catalog import apify_key
from import_social import normalized
from post_place_leads import PlaceLeads, write_leads
from review_social_posts import TOPICS, profile_key

patterns = {key: re.compile(r"\b(?:" + value + r")\b") for key, value in TOPICS.items()}


def summarize(post, item, checked):
    platform, code = apify_key(post["url"])
    if (apify_key(item["url"]) != (platform, code) or item["platform"] != platform
            or item["id"] != code):
        raise ValueError("Widget does not match the indexed post")
    status = item["status"]
    text = (item.get("caption") or "").strip()
    if status == "read" and not text:
        raise ValueError("A successful widget check needs a visible caption")
    if status == "read" and not any(c.isalpha() or c.isdigit() for c in text):
        status = "symbols"
    if status not in {"read", "symbols", "caption-missing", "size-limit", "unavailable", "http-error"}:
        raise ValueError("Unknown widget outcome")
    # The embed exposes bylines separately. Neither the original request nor
    # @handles in the caption are sufficient evidence of an author's identity.
    names = {item.get("owner"), *item.get("collaborators", [])} - {None, ""}
    matched = [url for url in post["profiles"] if profile_key(url, platform) in names] if status == "read" else []
    lower = normalized(text)
    topics = [name for name, rx in patterns.items() if rx.search(lower)] if status == "read" else []
    return [platform, code, date.fromisoformat(checked).isoformat(), status,
            ",".join(matched) or "-", ",".join(topics) or "-"]


def scheduled(posts, batch_size, today):
    """Cycle through a stable list in daily chunks, including the final short batch."""
    if not batch_size:
        return sorted(posts, key=lambda p: (p.get("access", {}).get("checked", ""), p["url"]))
    ordered = sorted(posts, key=lambda p: p["url"])
    groups = (len(ordered) + batch_size - 1) // batch_size
    start = today.toordinal() % groups * batch_size
    return ordered[start:start + batch_size]


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("files", nargs="*", type=Path, help="Fresh read_native_embeds.py JSON batches")
    cli.add_argument("--atlas", type=Path, default=Path("public/atlas.json"))
    cli.add_argument("--queue", type=Path, help="Write discovered URLs for the next fresh read")
    cli.add_argument("--receipts", type=Path, help="Single reviewed redacted batch from the daily job")
    cli.add_argument("--daily", type=int, help="Limit the queue to a rotating UTC calendar batch of this size")
    cli.add_argument("--merge", action="store_true", help="Carry over untested atlas receipts verbatim")
    cli.add_argument("--out", type=Path, default=Path(".cache/public-post-checks.tsv"))
    cli.add_argument("--leads", type=Path, help="Separate, redacted review queue for unlinked captions")
    args = cli.parse_args()
    if args.leads and (not args.files or args.leads.resolve() in
                       {p.resolve() for p in [args.atlas, args.out, args.queue, args.receipts, *args.files] if p}):
        cli.error("--leads requires fresh widgets and a separate output file")
    atlas = json.loads(args.atlas.read_text())
    matcher = PlaceLeads(atlas["records"]) if args.leads else None
    leads = []
    social = atlas["social"]
    posts = social["postIndex"] + social["additionalPosts"]
    indexed = {apify_key(post["url"]): post for post in posts}
    if not indexed or None in indexed or len(indexed) != len(posts):
        cli.error("Index must contain unique public permalinks")
    if args.daily is not None and (args.daily < 1 or not args.queue):
        cli.error("--daily needs --queue and a positive batch size")
    if args.queue:
        args.queue.parent.mkdir(parents=True, exist_ok=True)
        ordered = scheduled(posts, args.daily, datetime.now(timezone.utc).date())
        args.queue.write_text(json.dumps({"urls": [p["url"] for p in ordered]}) + "\n")
        print(len(ordered), "permalinks in queue")
        if not args.files and not args.receipts:
            return
    if not args.files and not args.receipts:
        cli.error("Use --queue, --receipts or specify one or more fresh widget batches")
    rows = {}
    if args.receipts:
        with args.receipts.open(encoding="utf-8") as stream:
            for row in csv.reader(stream, delimiter="\t", quoting=csv.QUOTE_NONE):
                key = tuple(row[:2])
                if len(row) != 6 or key not in indexed or key in rows:
                    cli.error("Malformed, unknown or repeated public receipt")
                stamp, status, authors, topics = row[2:]
                matched = authors.split(",") if authors != "-" else []
                signals = topics.split(",") if topics != "-" else []
                if (date.fromisoformat(stamp).isoformat() != stamp
                        or status not in {"read", "symbols", "caption-missing", "size-limit", "unavailable", "http-error"}
                        or not set(matched) <= set(indexed[key]["profiles"]) or not set(signals) <= TOPICS.keys()
                        or len(set(matched)) != len(matched) or len(set(signals)) != len(signals)
                        or (status != "read" and (matched or signals))):
                    cli.error("Invalid authors, topics, status or date")
                rows[key] = row
    for path in args.files:
        batch = json.loads(path.read_text())
        for widget in batch["items"]:
            key = apify_key(widget["url"])
            if key not in indexed or key in rows:
                cli.error("Unexpected or duplicate widget result")
            # Use the individual receipt date, never re-date cached reads.
            rows[key] = summarize(indexed[key], widget, widget["checked"])
            if matcher and (lead := matcher.candidate(indexed[key], rows[key], widget.get("caption"))):
                leads.append(lead)
    if not rows:
        cli.error("No checked posts")
    fresh = len(rows)
    if args.merge:
        for key, post in indexed.items():
            receipt = post.get("access")
            if not receipt:
                continue
            if key in rows:
                if rows[key][2] < receipt["checked"]:
                    cli.error("An older batch cannot replace a newer receipt")
                continue
            rows[key] = [*key, receipt["checked"], receipt["status"],
                         ",".join(receipt["credited"]) or "-", ",".join(receipt["topics"]) or "-"]
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text("".join("\t".join(rows[k]) + "\n" for k in sorted(rows)), encoding="utf-8")
    if args.leads:
        write_leads(args.leads, leads)
    print(fresh, "fresh receipts,", len(rows) - fresh, "carried forward,", len(indexed) - len(rows), "absent")


if __name__ == "__main__":
    main()
