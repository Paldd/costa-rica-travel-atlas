"""Build the public data snapshot from the editorial tables."""

import csv
import json
import math
import re
from datetime import date
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from editorial_urls import canonical, host
from road_services import LINK_FIELDS, SERVICE_FIELDS, attach_services


ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
SOURCE_FIELDS = ("id", "kind", "title", "url", "scope")
POST_FIELDS = ("profile", "source", "checked", "published")
POST_COPY_FIELDS = ("profile", "source", "count", "first", "last", "checked")
POST_COPY_ITEM_FIELDS = ("profile", "published", "summary", "record")
PUBLISHER_FIELDS = ("profile", "site", "archive", "checked")
PROFILE_CHECK_FIELDS = ("profile", "checked", "status", "detail")
APIFY_FIELDS = ("profile", "checked", "status", "count", "texts", "first", "last")
APIFY_LINK_FIELDS = ("url", "published", "profile", "coauthors", "text", "topics")
PROFILE_CHECK_STATUSES = {"feed-visible", "grid-visible", "profile-only", "login-required"}
RANK_FIELDS = ("platform", "profile", "rank", "followers", "precision", "checked", "countSource", "category", "zone")
SOCIAL_DOMAINS = {
    "Instagram": {"www.instagram.com"},
    "Facebook": {"www.facebook.com", "web.facebook.com"},
}
POINT_FIELDS = ("id", "name", "lat", "lon", "source")
RECORD_FIELDS = (
    "id", "kind", "region", "title", "native", "level", "days", "activities",
    "audience", "access", "sleep", "sources", "summary", "plan", "conditions", "distance",
)
LIST_FIELDS = ("activities", "audience", "access", "sleep", "sources")
REGIONS = {
    "central", "north", "guanacaste", "nicoya", "centralpac", "mountains", "south", "caribbean",
    "ometepe", "leon", "rivas-coast", "rio-san-juan", "chiriqui-coast", "chiriqui-highlands", "bocas",
}


def read_table(path, fields):
    with path.open(encoding="utf-8", newline="") as file:
        reader = csv.reader(file, delimiter="\t", quoting=csv.QUOTE_NONE)
        for line, parts in enumerate(reader, 1):
            if not parts or parts[0].startswith("#"):
                continue
            if len(parts) != len(fields):
                raise ValueError(f"{path.name}:{line} has {len(parts)} cells, expected {len(fields)}")
            yield dict(zip(fields, (x.strip() for x in parts)))


def read_sources():
    for path in (DATA / "sources.tsv", *sorted(DATA.glob("sources-*.tsv"))):
        yield from read_table(path, SOURCE_FIELDS)


def read_records():
    for path in sorted(DATA.glob("catalog*.tsv")):
        for record in read_table(path, RECORD_FIELDS):
            for key in LIST_FIELDS:
                record[key] = record[key].split(",") if record[key] else []
            record["days"] = float(record["days"])
            record["distance"] = float(record["distance"]) if record["distance"] else None
            yield record
    for path in (DATA / "places-abroad.json", DATA / "expeditions.json", *sorted(DATA.glob("expeditions-*.json"))):
        if path.is_file():
            yield from json.loads(path.read_text(encoding="utf-8"))


def read_outing_details(sources, points, record_ids):
    details = {}

    def evidence(entry, refs):
        checked = entry.get("checked", "")
        return (bool(refs) and all(ref in sources for ref in refs)
                and date.fromisoformat(checked).isoformat() == checked)

    def choices(values, allowed):
        return isinstance(values, list) and set(values) <= allowed and len(values) == len(set(values))

    def calendar_date(value):
        try:
            return date.fromisoformat(value).isoformat() == value
        except (TypeError, ValueError):
            return False

    for path in sorted(DATA.glob("outing-details*.json")):
        for key, entry in json.loads(path.read_text(encoding="utf-8")).items():
            if key not in record_ids or details.get(key, {}).keys() & entry.keys():
                raise ValueError(f"Unknown record or duplicate outing details for {key}")
            if not entry or entry.keys() - {"campsite", "drive", "schedule", "bikeAccess"}:
                raise ValueError(f"Unknown outing detail field for {key}")
            if "bikeAccess" in entry:
                bike = entry["bikeAccess"]
                if (bike.get("kind") not in {"park", "tour", "rider", "check", "restricted", "service", "event"}
                        or not bike.get("notes", "").strip() or not evidence(bike, bike["sources"])):
                    raise ValueError(f"Invalid e-bike access evidence for {key}")
            if campsite := entry.get("campsite"):
                pitches = campsite["pitches"]
                if not pitches or len({pitch["name"] for pitch in pitches}) != len(pitches):
                    raise ValueError(f"Missing or duplicate camping pitches for {key}")
                for pitch in pitches:
                    if (not pitch["name"].strip() or not evidence(pitch, pitch["sources"])
                            or not pitch["sleep"] or not choices(pitch["sleep"], {"tent", "roof"})
                            or ("requestName" in pitch and (not isinstance(pitch["requestName"], str)
                                or not pitch["requestName"].strip() or len(pitch["requestName"]) > 100))
                            or ("minGuests" in pitch and (type(pitch["minGuests"]) is not int or pitch["minGuests"] < 1))
                            or pitch["fire"] not in {"private", "group", "shared", "designated", "permitted", "prohibited", "unknown"}
                            or pitch["privacy"] not in {"private", "shared", "unknown"}
                            or not choices(pitch["access"], {"car", "high", "4x4"})
                            or not choices(pitch["amenities"], {
                                "toilet", "shower", "kitchen", "electricity", "drinking-water", "view", "quiet", "kids",
                            })):
                        raise ValueError(f"Invalid camping pitch for {key}: {pitch['name']}")
                    proof = pitch.get("roofEvidence")
                    if "roof" in pitch["sleep"]:
                        if (not isinstance(proof, dict) or proof.get("kind") not in {"host", "guide", "vehicle"}
                                or proof.get("source") not in pitch["sources"] or not calendar_date(proof.get("checked"))):
                            raise ValueError(f"Missing roof evidence for {key}: {pitch['name']}")
                    elif proof is not None:
                        raise ValueError(f"Unexpected roof evidence on ground-only pitch for {key}")
                    if "price" in pitch:
                        price = pitch["price"]
                        for fee in ("followingNight", "vehicleFee", "pitchFee"):
                            if fee in price and (price["unit"] != "person-night" or price["currency"] != "CRC"
                                                 or type(price[fee]) is not int or price[fee] < 0):
                                raise ValueError(f"Invalid {fee} for {key}: {pitch['name']}")
                        if "family" in price:
                            rate = price["family"]
                            if (price["unit"] not in {"person-night", "adult-night"}
                                    or any(k in price for k in ("followingNight", "vehicleFee", "pitchFee"))
                                    or rate.get("category") not in {"standard", "national", "international"}
                                    or rate.get("source") not in pitch["sources"] or not calendar_date(rate.get("checked"))
                                    or type(rate.get("adult")) is not int or rate["adult"] <= 0
                                    or (rate["category"] == "standard" and rate["adult"] != price["amount"])
                                    or type(rate.get("fullFrom")) is not int or not 1 <= rate["fullFrom"] <= 18
                                    or not isinstance(rate.get("bands"), list) or not rate["bands"]):
                                raise ValueError(f"Check family price and nightly basis for {key}")
                            last = -1
                            for band in rate["bands"]:
                                if (not isinstance(band, list) or len(band) != 3 or not all(type(n) is int for n in band)
                                        or not last < band[0] <= band[1] < rate["fullFrom"]
                                        or not 0 <= band[2] <= rate["adult"]):
                                    raise ValueError(f"Check overlapping or invalid child prices for {key}")
                                last = band[1]
                        amount = price["amount"]
                        if (type(amount) not in {int, float} or not math.isfinite(amount) or amount < 0
                                or price["currency"] not in {"CRC", "USD"}
                                or price["unit"] not in {"person", "person-night", "adult-night",
                                    "child-night", "pair-night", "tent", "pitch-night", "vehicle-night", "group-night", "vehicle"}):
                            raise ValueError(f"Invalid camping price for {key}: {pitch['name']}")
            if drive := entry.get("drive"):
                if drive.keys() - {"lindora", "sanJose"}:
                    raise ValueError(f"Unknown drive origin for {key}")
                for route in drive.values():
                    if (type(route["minutes"]) is not int or route["minutes"] <= 0
                            or route["point"] not in points or not evidence(route, [route["source"]])):
                        raise ValueError(f"Invalid driving estimate for {key}")
            if schedule := entry.get("schedule"):
                if (not schedule["weekdays"] or not choices(schedule["weekdays"], set(range(1, 8)))
                        or any(type(day) is not int for day in schedule["weekdays"])
                        or not evidence(schedule, [schedule["source"]])):
                    raise ValueError(f"Invalid weekly schedule for {key}")
                if any(field in schedule and not calendar_date(schedule[field]) for field in ("starts", "ends")):
                    raise ValueError(f"Invalid schedule bounds for {key}")
                starts = schedule.get("starts", "0001-01-01")
                ends = schedule.get("ends", "9999-12-31")
                excluded_dates = schedule.get("excludedDates", [])
                if (starts > ends or not isinstance(excluded_dates, list)
                        or any(not calendar_date(day) or not starts <= day <= ends for day in excluded_dates)
                        or len(excluded_dates) != len(set(excluded_dates))):
                    raise ValueError(f"Invalid schedule range or excluded dates for {key}")
            details.setdefault(key, {}).update(entry)
    return details


def publication_path(value, platform):
    url = urlsplit(value)
    if url.scheme != "https" or url.username or url.password or url.hostname not in SOCIAL_DOMAINS.get(platform, ()):
        return None
    parts = url.path.strip("/").split("/")
    if platform == "Instagram":
        return parts if len(parts) in {2, 3} and parts[-2] in {"p", "reel"} else None
    if platform == "Facebook" and url.path == "/permalink.php":
        key = apify_key(value)
        return ["permalink.php", key[1]] if key else None
    return parts if len(parts) >= 2 and parts[-2] in {"posts", "reel", "videos"} else None


def attach_public_checks(social, checks, notes):
    """Keep observed widget access separate from archived text and historical browser reads."""
    posts = social["postIndex"] + social["additionalPosts"]
    index = {apify_key(item["url"]): item for item in posts}
    profiles = {item["url"]: item for item in social["profiles"]}
    for p in profiles.values():
        p["access"] = dict(indexed=0, checked=0, texts=0, credited=0, linked=0)
    for row in checks:
        key = (row["platform"], row["id"])
        item = index.get(key)
        who = [] if row["credited"] == "-" else row["credited"].split(",")
        topics = [] if row["topics"] == "-" else row["topics"].split(",")
        checked = date.fromisoformat(row["checked"]).isoformat()
        status = row["status"]
        if (item is None or "access" in item or checked < item["published"]
                or status not in {"read", "caption-missing", "symbols", "size-limit", "http-error", "unavailable"}
                or len(set(who)) != len(who) or not set(who) <= set(item["profiles"])
                or len(set(topics)) != len(topics) or (status != "read" and (who or topics))):
            raise ValueError(f"Inconsistent public post receipt for {key}")
        item["access"] = dict(checked=checked, status=status, credited=who, topics=topics)
    for post in sorted(posts, key=lambda x: x["published"], reverse=True):
        receipt = post.get("access")
        for url in post["profiles"]:
            rollup = profiles[url]["access"]
            rollup["indexed"] += 1
            rollup["linked"] += int(bool(post["places"]))
            if not receipt:
                continue
            rollup["checked"] += 1
            rollup["lastCheck"] = max(rollup.get("lastCheck", ""), receipt["checked"])
            if receipt["status"] == "read":
                rollup["texts"] += 1
                if url in receipt["credited"]:
                    rollup["credited"] += 1
                    rollup.setdefault("example", post["url"])
    for note in notes:
        profile = profiles.get(note["profile"])
        if not profile or "profileNote" in profile or not note["note"]:
            raise ValueError("Invalid or repeated profile check")
        profile["profileNote"] = dict(checked=date.fromisoformat(note["checked"]).isoformat(), note=note["note"])
    receipts = [item["access"] for item in posts if "access" in item]
    social["overview"]["publicAccess"] = dict(
        posts=len(receipts), texts=sum(row["status"] == "read" for row in receipts),
        creditedPosts=sum(bool(row["credited"]) for row in receipts),
        profiles=sum(p["access"]["checked"] > 0 or "profileNote" in p for p in profiles.values()),
        creditedProfiles=sum(p["access"]["credited"] > 0 for p in profiles.values()),
        first=min((row["checked"] for row in receipts), default=""),
        last=max((row["checked"] for row in receipts), default=""),
    )


def apify_key(url):
    """Accept only public, canonical permalinks. Do not expose media or tracking URLs."""
    parsed = urlsplit(url)
    if parsed.scheme != "https" or parsed.fragment or parsed.netloc not in {"www.instagram.com", "www.facebook.com"}:
        return None
    if parsed.netloc == "www.instagram.com":
        match = re.fullmatch(r"/(?:[\w.]+/)?(?:p|reel|tv|reels)/([\w-]{7,16})/?", parsed.path)
        if match and not parsed.query:
            return "Instagram", match[1]
    elif parsed.path == "/permalink.php":
        args = parse_qs(parsed.query)
        if (re.fullmatch(r"id=\d+&story_fbid=[A-Za-z0-9]+", parsed.query)
                and "story_fbid" in args):
            return "Facebook", args["story_fbid"][0]
    elif not parsed.query:
        match = re.fullmatch(r"/(?:[A-Za-z0-9._-]+/)?(?:posts|videos|reel)/([A-Za-z0-9_-]+|\d+:\d+)/?", parsed.path)
        if match:
            return "Facebook", match[1]
    return None


# These are hints in source descriptions. Never attribute them to an unread caption.
SOURCE_TOPICS = {
    "camping": r"\b(?:кемпинг|гл[еэ]мпинг|палатк|автопалат|camping|glamping|acampar|campamento)",
    "rooftent": r"автопалат|палатк\w* на крыш|rooftop tent|tienda de techo",
    "hiking": r"\b(?:троп[ыаеуой]|поход|треккинг|трекинг|пеш[иеа]|sender[oi]|caminata|hiking)",
    "cycling": r"\b(?:велосипед|велопрогул|веломарш|велотр|mtb|ciclismo|bicicleta|mountain bik)",
    "ebike": r"электровел|e[- ]?(?:mtb|bike)\b",
    "trailrun": r"трейлран|трейлов\w+ бег|забег|trail run|ultratrail",
    "farm": r"\b(?:ферм[аеыу]|финк[еиау]|асьенд|finca|hacienda)",
    "offroad": r"4[×хx]4|внедорож|бездорож|overland",
    "falls": r"водопад|catarata|cascada|waterfall",
    "coffee": r"\b(?:кофе|coffee|caf[eé])",
    "wildlife": r"\b(?:птиц|кито[вм]|дельфин|ленивц|черепах|фауна|wildlife|avistamiento)",
    "horse": r"\b(?:конн[аыуо]|лошад|верхом|cabalgata|horseback)",
    "family": r"\b(?:для детей|с детьми|детск|niñ[oa]s)",
    "paddle": r"\b(?:рафтинг|каяк|байдарк|пакрафт|сапборд|sup\b|rafting|kayak|paddleboard)",
    "beach": r"\b(?:пляж|playa|beach)",
    "boat": r"\b(?:лодк|лодоч|катамаран|катер|яхт|паром|boat|catamar[aá]n|lancha)",
    "surf": r"\b(?:с[её]рф|surf)",
    "fishing": r"рыбал|рыболов|ловл[ияюе] рыб|\bpesca\b|fishing",
    "thermal": r"термальн|горяч\w+ источ|termales|hot springs",
    "canopy": r"зиплайн|канопи|подвесн\w+ мост|canopy|zipline|puentes colgantes",
    "scuba": r"дайвинг|buceo|scuba",
    "snorkel": r"сноркл|сноркел|snorkel",
    "bio": r"биолюмин|biolumin",
    "utv": r"\b(?:багги|квадроцикл|utv\b|atv\b|cuadraciclo)",
    "border": r"погранпереход|переход границ|frontera",
}


def link_direct_posts(social, sources, source_keys, cards):
    """Merge by network and native ID while preserving the exact Apify sample."""
    sample = {apify_key(row["url"]): row for row in social["postIndex"]}
    direct = {}
    for profile in social["profiles"]:
        for post in profile.get("postLinks", []):
            key = apify_key(sources[post["source"]]["url"])
            if not key or key in direct:
                raise ValueError(f"Invalid or duplicate permalink in {post['source']}")
            direct[key] = profile["url"], post
    # A verified byline on a submitted Reel does not add a profile to the ranking
    # or turn the permalink into an Apify observation.
    credits = {}
    ranked = {p["url"].rstrip("/").casefold() for p in social["profiles"]}
    for row in read_table(DATA / "external-post-authors.tsv", ("source", "handle", "checked")):
        key = apify_key(sources[row["source"]]["url"])
        handle = row["handle"]
        profile = f"https://www.instagram.com/{handle}/"
        if (not key or key[0] != "Instagram" or key in sample or key in direct or key in credits
                or not re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_.]{0,29}", handle)
                or profile.rstrip("/").casefold() in ranked or source_keys.get(key) != row["source"]):
            raise ValueError(f"Check external Instagram author for {row['source']}")
        credits[key] = dict(handle=handle, url=profile, checked=date.fromisoformat(row["checked"]).isoformat())
    extra = []
    for key in sorted(source_keys):
        author, post = direct.get(key, (None, {}))
        ref = post.get("source", source_keys[key])
        source = sources[ref]
        if key in sample:
            item = sample[key]
            if not author:
                continue
            if author not in item["profiles"]:
                raise ValueError(f"Check author attribution in {ref}")
            if post.get("published") and post["published"] != item["published"]:
                item["registryPublished"] = post["published"]
        else:
            url = source["url"]
            video = source["kind"] == "video" or re.search(r"/(videos|reels?)/", urlsplit(url).path)
            description = source["title"] + " " + source["scope"]
            item = {
                "url": url, "source": ref, "published": post.get("published", ""),
                "profiles": [author] if author else [], "hasText": None,
                "format": "video" if video else "post", "places": sorted(cards.get(key, [])),
                "topics": [k for k, pattern in SOURCE_TOPICS.items() if re.search(pattern, description, re.I)],
            }
            if key in credits:
                item["externalAuthor"] = credits[key]
            extra.append(item)
        if author:
            item["directChecked"] = post["checked"]
    social["additionalPosts"] = sorted(extra, key=lambda x: (x["published"], x.get("directChecked", "")), reverse=True)
    # A publisher can link to a post without owning it or sharing its caption.
    indexed = {apify_key(item["url"]): item for item in social["postIndex"] + extra}
    for key, item in indexed.items():
        item["platform"] = key[0]
    for row in read_table(DATA / "post-embeds.tsv", ("source", "publisher", "checked")):
        key = apify_key(sources[row["source"]]["url"])
        post = indexed.get(key)
        publisher = sources[row["publisher"]]["url"]
        if (not post or "embedded" in post or not publisher.startswith("https://")
                or re.search(r"(^|\.)(instagram|facebook)\.com$", host(publisher))):
            raise ValueError(f"Invalid or duplicate publisher reference for {row['source']}")
        post["embedded"] = dict(publisher=row["publisher"], checked=date.fromisoformat(row["checked"]).isoformat())


def attach_travel_ideas(social, records, sources):
    """Keep editorial suggestions separate from evidence, source attribution and coverage."""
    posts = {apify_key(post["url"]): post for post in social["postIndex"] + social["additionalPosts"]}
    trips = {r["id"] for r in records if r["kind"] == "trip"}
    fields = ("source", "trip", "reason", "checked")
    for row in read_table(DATA / "post-inspirations.tsv", fields):
        key = apify_key(sources[row["source"]]["url"])
        post = posts.get(key)
        if (not post or post["places"] or "inspiration" in post
                or row["trip"] not in trips or not row["reason"].strip()):
            raise ValueError(f"Check named place or duplicate travel idea for {row['source']}")
        post["inspiration"] = {"id": row["trip"], "note": row["reason"],
                               "checked": date.fromisoformat(row["checked"]).isoformat()}


def attach_post_index(social, records, sources, formats):
    profiles = {p["url"]: p for p in social["profiles"]}
    source_keys = {key: source_id for source_id, source in sources.items()
                   if (key := apify_key(source["url"]))}
    cards = {}
    for record in records:
        dossier = record.get("dossier", {})
        refs = set(record["sources"] + dossier.get("videos", []) + dossier.get("galleries", []))
        for section in dossier.get("sections", []):
            refs.update(section["sources"])
        links = [sources[ref]["url"] for ref in refs] + [post["url"] for post in record["posts"]]
        for url in links:
            if key := apify_key(url):
                cards.setdefault(key, set()).add(record["id"])
    index, seen, grouped = [], set(), {}
    for row in read_table(DATA / "apify-post-index.tsv", APIFY_LINK_FIELDS):
        key = apify_key(row["url"])
        if not key or key in seen or row["text"] not in {"0", "1"}:
            raise ValueError(f"Invalid or repeated Apify post: {row['url']}")
        seen.add(key)
        topics = row["topics"].split(",") if row["topics"] != "-" else []
        if len(set(topics)) != len(topics) or (topics and row["text"] == "0"):
            raise ValueError(f"Invalid topics for {row['url']}")
        feeds = [] if row["profile"] == "-" else [row["profile"]]
        if row["coauthors"] != "-":
            feeds.extend(row["coauthors"].split(","))
        if not feeds or len(set(feeds)) != len(feeds):
            raise ValueError(f"Invalid credits for {row['url']}")
        item = {"url": row["url"], "published": row["published"], "hasText": row["text"] == "1",
                "profiles": feeds, "topics": topics, "places": sorted(cards.get(key, []))}
        item["format"] = formats.get(key, "post")
        if row["profile"] == "-":
            item["coauthorOnly"] = True
        if key in source_keys:
            item["source"] = source_keys[key]
        for url in feeds:
            profile = profiles[url]
            sample = profile.get("apify")
            if (not sample or sample["status"] != "sample" or key[0] != profile["platform"]
                    or date.fromisoformat(row["published"]) > date.fromisoformat(sample["checked"])):
                raise ValueError(f"Post does not match the sampled profile: {url}")
            grouped.setdefault(url, []).append(item)
        index.append(item)
    if formats.keys() - seen:
        raise ValueError("Media entry missing from post index")
    for url, profile in profiles.items():
        sample = profile.get("apify")
        if not sample or sample["status"] != "sample":
            continue
        items = grouped.get(url, [])
        dates = sorted(item["published"] for item in items)
        if (not dates or [len(items), sum(item["hasText"] for item in items), dates[0], dates[-1]]
                != [sample["count"], sample["texts"], sample["first"], sample["last"]]):
            raise ValueError(f"Published links do not match coverage for {url}")
    social["postIndex"] = sorted(index, key=lambda item: item["published"], reverse=True)
    link_direct_posts(social, sources, source_keys, cards)
    social["overview"]["apifyWithText"] = sum(item["hasText"] for item in index)
    social["overview"]["apifyProfilesWithText"] = sum(p.get("apify", {}).get("texts", 0) > 0 for p in profiles.values())


def build_social(sources_by_id, record_ids, aliases, *,
                 review_path=DATA / "publisher-review-coverage.json"):
    social = json.loads((DATA / "social-coverage.json").read_text())
    profiles = {profile["url"]: profile for profile in social["profiles"]}
    ranks = {platform: set() for platform in SOCIAL_DOMAINS}
    for row in read_table(DATA / "profile-ranking.tsv", RANK_FIELDS):
        profile = profiles[row.pop("profile")]
        platform = row.pop("platform")
        rank = int(row.pop("rank"))
        followers = int(row.pop("followers"))
        checked = row.pop("checked")
        count_source = urlsplit(row["countSource"])
        if (
            platform != profile["platform"] or "rank" in profile or rank in ranks[platform]
            or followers <= 1000 or row["precision"] not in {"exact", "round"}
            or count_source.scheme != "https" or count_source.hostname not in SOCIAL_DOMAINS[platform]
        ):
            raise ValueError(f"Invalid ranking for {profile['url']}")
        profile.update(row, rank=rank, followers=followers, countChecked=date.fromisoformat(checked).isoformat())
        ranks[platform].add(rank)
    if any(values != set(range(1, 101)) for values in ranks.values()) or any("rank" not in row for row in profiles.values()):
        raise ValueError("Incomplete scope of the social rankings")
    social["profiles"].sort(key=lambda row: (row["platform"] != "Instagram", row["rank"]))
    for item in read_table(DATA / "apify-coverage.tsv", APIFY_FIELDS):
        url = item.pop("profile")
        profile = profiles.get(url)
        if not profile or "apify" in profile or item["status"] not in {"sample", "restricted", "empty"}:
            raise ValueError(f"Invalid or repeated Apify check for {url}")
        checked = date.fromisoformat(item["checked"])
        count, texts = int(item["count"]), int(item["texts"])
        if not 0 <= texts <= count or (item["status"] == "sample") != (count > 0):
            raise ValueError(f"Invalid Apify count for {url}")
        if count:
            if not date.fromisoformat(item["first"]) <= date.fromisoformat(item["last"]) <= checked:
                raise ValueError(f"Invalid Apify date range for {url}")
        elif (item.pop("first"), item.pop("last")) != ("-", "-"):
            raise ValueError(f"Unexpected dates for empty Apify result for {url}")
        profile["apify"] = {**item, "count": count, "texts": texts}
    social["overview"]["apifyChecked"] = sum("apify" in p for p in profiles.values())
    social["overview"]["apifySamples"] = sum(p.get("apify", {}).get("status") == "sample" for p in profiles.values())
    for receipt in read_table(DATA / "profile-browser-checks.tsv", PROFILE_CHECK_FIELDS):
        profile_url = receipt.pop("profile")
        profile = profiles.get(profile_url)
        if (not profile or "liveCheck" in profile or not receipt["detail"]
                or receipt["status"] not in PROFILE_CHECK_STATUSES):
            raise ValueError(f"Invalid browser check for {profile_url}")
        receipt["checked"] = date.fromisoformat(receipt["checked"]).isoformat()
        profile["liveCheck"] = receipt
    for publisher in read_table(DATA / "profile-publishers.tsv", PUBLISHER_FIELDS):
        profile = profiles.get(publisher.pop("profile"))
        site = publisher["site"]
        archive = publisher["archive"]
        if not profile or "publisher" in profile or site not in sources_by_id or (archive and archive not in sources_by_id):
            raise ValueError(f"Invalid publisher link for {site}")
        publisher["checked"] = date.fromisoformat(publisher["checked"]).isoformat()
        profile["publisher"] = publisher
    if review_path.exists():
        review = json.loads(review_path.read_text(encoding="utf-8"))
        archives = review.pop("bySource")
        run = urlsplit(review["runUrl"])
        if (
            run.scheme != "https" or run.hostname != "github.com"
            or not run.path.startswith("/Paldd/costa-rica-travel-atlas/actions/runs/")
            or not (0 <= review["pagesRead"] <= review["pagesChecked"])
            or review["pagesReadToDate"] < review["pagesRead"]
            or not (0 <= review["archivesRead"] <= review["archives"])
        ):
            raise ValueError("Invalid publisher archive review receipt")
        review["dayUtc"] = date.fromisoformat(review["dayUtc"]).isoformat()
        history = review.get("history") is True
        pages_seen = set()
        pages_in_run = 0
        for source, coverage in archives.items():
            read, indexed = coverage["read"], coverage["indexed"]
            pages = coverage.get("pages", [])
            indexed_counts = isinstance(read, int) and isinstance(indexed, int) and 0 <= read <= indexed
            past_archive = history and read is None and indexed is None and bool(pages)
            if source not in sources_by_id or not (indexed_counts or past_archive):
                raise ValueError(f"Invalid publisher archive coverage for {source}")
            if not history and len(pages) > read:
                raise ValueError(f"Invalid displayed archive pages for {source}")
            archive_host = host(sources_by_id[source]["url"])
            for page in pages:
                url = urlsplit(page["url"])
                page_key = canonical(page["url"])
                if (
                    url.scheme != "https" or url.username or url.password or not url.hostname
                    or host(page["url"]) != archive_host or not page["title"].strip()
                    or page_key in pages_seen
                ):
                    raise ValueError(f"Invalid read page for {source}: {page['url']}")
                pages_seen.add(page_key)
                if page.get("published"):
                    page["published"] = date.fromisoformat(page["published"]).isoformat()
                if history:
                    page["checked"] = date.fromisoformat(page["checked"]).isoformat()
                    if page["checked"] > review["dayUtc"] or not isinstance(page.get("readThisRun", False), bool):
                        raise ValueError(f"Invalid verification date for {source}: {page['url']}")
                    pages_in_run += page.get("readThisRun", False)
        if history and (len(pages_seen) != review["pagesReadToDate"] or pages_in_run != review["pagesRead"]):
            raise ValueError("The publisher coverage counts do not match the listed articles")
        linked_archives = set()
        for profile in profiles.values():
            publisher = profile.get("publisher")
            if publisher and publisher["archive"] in archives:
                publisher["coverage"] = archives[publisher["archive"]]
                linked_archives.add(publisher["archive"])
        review["guidePages"] = {
            source: coverage["pages"] for source, coverage in archives.items()
            if coverage.get("pages") and source not in linked_archives
        }
        social["publisherReview"] = review
    seen_posts = set()
    for post in read_table(DATA / "public-posts.tsv", POST_FIELDS):
        profile = profiles.get(post["profile"])
        source = sources_by_id.get(post["source"])
        if not profile or not source:
            raise ValueError(f"Invalid public post entry for {post['source']}")
        platform = profile["platform"]
        parts = publication_path(source["url"], platform)
        if not parts or (platform == "Instagram" and len(parts) == 3
                         and parts[0].lower() != urlsplit(profile["url"]).path.strip("/").lower()):
            raise ValueError(f"Invalid direct {platform} publication for {post['source']}")
        # Facebook can present the same video under either /videos/ or /reel/.
        key = (platform, parts[-1])
        if key in seen_posts:
            raise ValueError(f"Expected a distinct direct {platform} publication for {post['source']}")
        checked = date.fromisoformat(post["checked"])
        link = {"source": source["id"], "checked": checked.isoformat()}
        if post["published"]:
            published = date.fromisoformat(post["published"])
            if published > checked:
                raise ValueError(f"Publication date after check for {source['id']}")
            link["published"] = published.isoformat()
        if platform == "Facebook":
            profile["posts"] += 1
        profile.setdefault("postLinks", []).append(link)
        seen_posts.add(key)
    if review := social.get("publisherReview"):
        pending = []
        seen_candidates = set()
        for row in review.get("nativeCandidates", []):
            parts = publication_path(row["url"], row["platform"])
            article = urlsplit(row["article"])
            checked = date.fromisoformat(row["checked"]).isoformat()
            origin = (article.hostname or "").removeprefix("www.") + article.path.lower().rstrip("/")
            if (not parts or article.scheme != "https" or article.username or article.password or origin not in pages_seen
                    or not row["title"].strip() or checked > review["dayUtc"]):
                raise ValueError(f"Invalid native candidate {row['url']}")
            key = (row["platform"], parts[-1])
            if key not in seen_posts and key not in seen_candidates:
                pending.append(row)
                seen_candidates.add(key)
        review["nativeCandidates"] = pending
    for profile in profiles.values():
        links = profile.get("postLinks", [])
        links.sort(key=lambda link: link.get("published", ""), reverse=True)
        dated = [link["published"] for link in links if "published" in link]
        if dated:
            profile["postPeriod"] = {"first": dated[-1], "last": dated[0]}
    copy_total = 0
    for sample in read_table(DATA / "public-post-copies.tsv", POST_COPY_FIELDS):
        profile = profiles.get(sample.pop("profile"))
        source = sources_by_id.get(sample["source"])
        if not profile or profile["platform"] != "Facebook" or "copySample" in profile or not source:
            raise ValueError(f"Invalid public copy sample for {sample['source']}")
        url = urlsplit(source["url"])
        first, last, checked = (date.fromisoformat(sample[key]) for key in ("first", "last", "checked"))
        count = int(sample["count"])
        if url.scheme != "https" or url.hostname in SOCIAL_DOMAINS["Facebook"] or not (0 < count and first <= last <= checked):
            raise ValueError(f"Invalid public copy period or source for {sample['source']}")
        profile["copySample"] = {**sample, "count": count}
        copy_total += count
    seen_copy_items = set()
    copy_items_path = DATA / "public-post-copy-items.tsv"
    copy_items = read_table(copy_items_path, POST_COPY_ITEM_FIELDS) if copy_items_path.exists() else ()
    for item in copy_items:
        profile = profiles.get(item.pop("profile"))
        sample = profile.get("copySample") if profile else None
        published = date.fromisoformat(item["published"]).isoformat()
        record = aliases.get(item["record"], item["record"])
        key = (profile["url"] if profile else "", published, item["summary"])
        if (
            not sample or not (sample["first"] <= published <= sample["last"])
            or not item["summary"] or key in seen_copy_items
            or (record and record not in record_ids)
        ):
            raise ValueError(f"Invalid public copy item: {key}")
        seen_copy_items.add(key)
        sample.setdefault("items", []).append({**item, "published": published, "record": record})
    for profile in profiles.values():
        sample = profile.get("copySample")
        if not sample or not sample.get("items"):
            continue
        items = sample["items"]
        items.sort(key=lambda item: item["published"], reverse=True)
        if (
            len(items) != sample["count"]
            or items[0]["published"] != sample["last"]
            or items[-1]["published"] != sample["first"]
        ):
            raise ValueError(f"Copy items do not match the sample for {profile['url']}")
    social["overview"]["facebookCopiedPosts"] = copy_total
    social["overview"]["facebookWithCopies"] = sum("copySample" in row for row in profiles.values())
    social["overview"]["facebookPosts"] = sum(platform == "Facebook" for platform, _ in seen_posts)
    social["overview"]["facebookWithPosts"] = sum(
        row["platform"] == "Facebook" and bool(row.get("postLinks")) for row in profiles.values()
    )
    social["overview"]["instagramOpenedPosts"] = sum(platform == "Instagram" for platform, _ in seen_posts)
    social["overview"]["instagramWithOpenedPosts"] = sum(
        row["platform"] == "Instagram" and bool(row.get("postLinks")) for row in profiles.values()
    )
    social["overview"]["instagramWithMultipleOpenedPosts"] = sum(
        row["platform"] == "Instagram" and len(row.get("postLinks", [])) > 1 for row in profiles.values()
    )
    social["overview"]["publisherLinks"] = sum("publisher" in row for row in profiles.values())
    social["overview"]["publisherArchiveLinks"] = sum(bool(row.get("publisher", {}).get("archive")) for row in profiles.values())
    social["overview"]["browserChecks"] = sum("liveCheck" in row for row in profiles.values())
    social["overview"]["visibleBrowserFeeds"] = sum(
        row.get("liveCheck", {}).get("status") == "feed-visible" for row in profiles.values()
    )
    return social


def report_sources(record, sources_by_id):
    dossier = record.get("dossier", {})
    references = [
        *record["sources"],
        *dossier.get("galleries", []),
        *dossier.get("accessNotice", {}).get("sources", []),
        *(ref for section in dossier.get("sections", []) for ref in section["sources"]),
        *(ref for stage in record.get("stages", []) for ref in stage.get("sources", [])),
    ]
    reports = {}
    for ref in references:
        source = sources_by_id[ref]
        if source["kind"] in {"experience", "track"}:
            reports.setdefault(source["url"].rstrip("/"), ref)
    return list(reports.values())


def video_source(source):
    if source["kind"] == "video" or source.get("postFormat") == "video":
        return True
    url = urlsplit(source["url"])
    host = (url.hostname or "").removeprefix("www.").removeprefix("m.")
    if host == "instagram.com":
        return bool(re.fullmatch(r"/(?:[\w.]+/)?reels?/[\w-]+/?", url.path))
    if host == "facebook.com":
        return bool(re.fullmatch(r"/(?:reel/|[^/]+/videos/)\d+/?", url.path))
    return host in {"youtube.com", "youtu.be"} and (
        url.path == "/watch" and "v=" in url.query
        or bool(re.fullmatch(r"/(?:shorts/|live/)?[\w-]{11}/?", url.path))
    )


def video_collection(source):
    url = urlsplit(source["url"])
    host = (url.hostname or "").removeprefix("www.").removeprefix("m.")
    if url.path.rstrip("/").split("/")[-1] in {"videos", "video-gallery"}:
        return True
    return host == "youtube.com" and bool(re.match(r"/(?:@[^/]+|(?:channel|user|c)/[^/]+|playlist)(?:/|$)", url.path))


def external_route_kind(source, route_maps):
    if source["id"] in route_maps:
        return "map"
    url = urlsplit(source["url"])
    host = (url.hostname or "").removeprefix("www.")
    path = url.path
    if source["kind"] == "track" or re.search(r"(?:\.gpx|/gpx/\d+)/?$", path, re.IGNORECASE):
        return "track"
    if host == "wikiloc.com" or host.endswith(".wikiloc.com"):
        if re.fullmatch(r"/[^/]+/[^/]+-\d+/?", path):
            return "track"
    if host == "trailforks.com" and path.startswith("/region/"):
        return "map"
    track_platforms = {
        "ridewithgps.com": r"/routes/\d+/?",
        "mtbproject.com": r"/trail/\d+(?:/[^/]+)?/?",
        "komoot.com": r"/(?:[a-z]{2}-[a-z]{2}/)?(?:smarttour|tour)/\d+(?:/[^/]+)?/?",
        "trailforks.com": r"/(?:route|trails)/[^/]+/?",
        "connect.garmin.com": r"/(?:app|modern)/course/\d+/?",
    }
    if host in track_platforms and re.fullmatch(track_platforms[host], path):
        return "track"
    return None


def reusable_media(record, sources, gallery_ids):
    dossier = record["dossier"]
    references = [
        *record["sources"],
        *(ref for section in dossier.get("sections", []) for ref in section["sources"]),
    ]
    additions = {
        "galleries": (ref for ref in references if ref in gallery_ids or sources[ref]["kind"] == "gallery"),
        "videos": (ref for ref in [*references, *dossier.get("galleries", [])] if video_source(sources[ref])),
    }
    for field, ids in additions.items():
        existing = dossier.get(field, [])
        known_urls = {sources[ref]["url"].rstrip("/") for ref in existing}
        # Keep editorial choices first. Additional media already has a source on this card.
        for ref in ids:
            url = sources[ref]["url"].rstrip("/")
            if url not in known_urls:
                existing.append(ref)
                known_urls.add(url)
        if existing:
            dossier[field] = existing
    if dossier.get("galleries") and dossier.get("videos"):
        video_urls = {sources[ref]["url"].rstrip("/") for ref in dossier["videos"] if video_source(sources[ref])}
        dossier["galleries"] = [
            ref for ref in dossier["galleries"] if sources[ref]["url"].rstrip("/") not in video_urls
        ]

    if collections := [ref for ref in dossier.get("videos", []) if video_collection(sources[ref])]:
        dossier["videoCollections"] = collections
        dossier["videos"] = [ref for ref in dossier["videos"] if ref not in collections]


def attach_stop_media(records, dossiers):
    def has_media(dossier):
        return any(dossier.get(field) for field in ("photos", "galleries", "videos", "videoCollections"))

    # Both the nearby link and an identical waypoint must support a match on a non-staged route.
    places_by_point = {}
    for row in records:
        dossier = dossiers.get(row["id"], {})
        if row["kind"] == "place" and has_media(dossier) and dossier.get("stops"):
            places_by_point.setdefault(dossier["stops"][0]["point"], []).append(row["id"])
    for row in records:
        dossier = dossiers.get(row["id"])
        if not dossier:
            continue
        stops = dossier["stops"]
        linked = [stop for stage in row.get("stages", []) for stop in stage["stops"]]
        if row["kind"] != "place" and not row.get("stages") and len(stops) > 1:
            nearby = set(dossier.get("nearby", []))
            for stop in stops:
                places = [key for key in places_by_point.get(stop["point"], []) if key in nearby]
                if len(places) == 1:
                    linked.extend(places)
                else:
                    photographed = [key for key in places if dossiers[key].get("photos")]
                    if len(photographed) == 1:
                        linked.extend(photographed)
        linked = [key for key in dict.fromkeys(linked) if has_media(dossiers.get(key, {}))]
        if linked:
            dossier["mediaStops"] = linked
        if not dossier.get("photos"):
            for stop in linked:
                if photo := next(iter(dossiers[stop].get("photos", [])), None):
                    dossier["stageCover"] = {**photo, "caption": f"Остановка · {photo['caption']}", "record": stop}
                    break
        if not dossier.get("photos") and not dossier.get("stageCover"):
            if photo := next((stop["photo"] for stop in stops if "photo" in stop), None):
                dossier["stageCover"] = {**photo, "caption": f"Остановка · {photo['caption']}"}


def attach_camp_trips(records):
    """Index named stops in staged itineraries separately from nearby road estimates."""
    camps = {row["id"]: row for row in records if row.get("campsite")}
    for trip in records:
        if (trip["kind"] != "trip" or trip["days"] < 2 or "camping" not in trip["activities"]
                or trip.get("stageUnit") == "stage" or trip["dossier"].get("accessNotice")):
            continue
        stops = dict.fromkeys(key for day in trip.get("stages", []) for key in day["stops"])
        for key in stops:
            camp = camps.get(key)
            if camp and not camp["dossier"].get("accessNotice"):
                camp.setdefault("campTrips", []).append(trip["id"])


def attach_route_areas(records):
    """Index local activities together with tours that start outside their destination."""
    by_id = {row["id"]: row for row in records}
    for area in json.loads((DATA / "route-areas.json").read_text(encoding="utf-8")):
        members = area.pop("members")
        pins = area.pop("pins", {})
        if pins.keys() - set(members):
            raise ValueError("Area pins must refer to members of the same area")
        if not members or not all(area[field].strip() for field in ("title", "query", "native")):
            raise ValueError("Incomplete route area")
        for order, key in enumerate(members):
            if key not in by_id or "area" in by_id[key]:
                raise ValueError(f"Unknown or repeated route area member: {key}")
            if key in pins and pins[key] not in {stop["point"] for stop in by_id[key]["dossier"]["stops"]}:
                raise ValueError(f"Area pin is not a stop on {key}")
            by_id[key]["area"] = {**area, "order": order, "point": pins.get(key)}


def attach_trip_variants(records, sources):
    """Compare trips or different approaches to the same destination."""
    by_id = {row["id"]: row for row in records}
    groups = json.loads((DATA / "trip-variants.json").read_text(encoding="utf-8"))
    for group in groups:
        kinds = set(group.get("kinds", ["trip"]))
        if not kinds or not kinds <= {"trip", "trail", "event"}:
            raise ValueError(f"Invalid route comparison kinds: {kinds}")
        if not group["title"].strip() or len(group["options"]) < 2:
            raise ValueError("Missing title or alternatives for trip comparison")
        for option in group["options"]:
            key = option["id"]
            if (key not in by_id or by_id[key]["kind"] not in kinds or "variants" in by_id[key]
                    or not option["label"].strip() or not option["note"].strip()):
                raise ValueError(f"Invalid or repeated trip alternative: {key}")
            if "source" in group and (group["source"] not in sources or group["source"] not in by_id[key]["sources"]):
                raise ValueError(f"Missing shared source for {key}")
            by_id[key]["variants"] = group


def read_closed_places(records, sources):
    """Keep permanent closures searchable but out of itineraries and camp filters."""
    rows = json.loads((DATA / "closed-places.json").read_text(encoding="utf-8"))
    if not isinstance(rows, list):
        raise ValueError("Expected a list of closed places")
    active = {row["id"]: row for row in records}
    seen = set()
    for row in rows:
        key, refs, names = row["id"], row["sources"], row["names"]
        alternative = active.get(row["alternative"])
        if (not key or key in seen or key in active or not row["title"].strip() or not row["text"].strip()
                or not isinstance(names, list) or any(not name.strip() for name in names)
                or not any(len(name) >= 4 and " " not in name for name in names)
                or not isinstance(refs, list) or len(set(refs)) < 2 or set(refs) - sources.keys()
                or not alternative or alternative.get("dossier", {}).get("accessNotice")):
            raise ValueError(f"Invalid closure or alternative for {key}")
        date.fromisoformat(row["checked"])
        seen.add(key)
    return rows


def attach_camp_links(records, sources, *, lodging=False):
    """Use checked road estimates for outings and overnight alternatives separately."""
    filename, field_name, max_minutes = (
        ("camp-lodging.tsv", "nearbyLodging", 45) if lodging else ("camp-outings.tsv", "outings", 60)
    )
    ids = {record["id"]: record for record in records}
    fields = ("camp", "activity", "origin", "destination", "minutes", "meters", "checked")
    source = "drive-osrm-fossgis"
    if source not in sources:
        raise ValueError("Missing road attribution")
    seen = set()
    for row in read_table(DATA / filename, fields):
        key = (row["camp"], row["activity"])
        camp, activity = (ids.get(item) for item in key)
        if (key in seen or not camp or not camp.get("campsite") or not activity
                or activity.get("campsite") or key[0] == key[1]):
            raise ValueError(f"Invalid camp connection in {filename}: {key}")
        if lodging:
            if (activity["kind"] != "place" or "lodge" not in activity["sleep"]
                    or "car" not in activity["access"] or not activity["dossier"].get("contacts")):
                raise ValueError(f"Check lodging and road access for {key}")
        elif (activity["kind"] not in {"place", "trail"} or activity["days"] > 1
              or activity.get("bikeAccess", {}).get("kind") == "service"):
            raise ValueError(f"Invalid camp and day activity: {key}")
        seen.add(key)
        if any(site["dossier"].get("accessNotice") for site in (camp, activity)):
            continue  # Withdraw connections immediately when a restriction is published.
        for site, field in ((camp, "origin"), (activity, "destination")):
            point = row[field]
            anchor = site.get("drive", {}).get("lindora", {}).get("point")
            if (point not in {stop["point"] for stop in site["dossier"]["stops"]}
                    or (anchor and point != anchor) or (not anchor and field == "origin")):
                raise ValueError(f"Check road point for {key}: {point}")
        minutes, meters = int(row["minutes"]), int(row["meters"])
        if not 1 <= minutes <= max_minutes or not 100 <= meters <= 120000 or row["origin"] == row["destination"]:
            raise ValueError(f"Invalid road estimate for {key}")
        camp.setdefault(field_name, []).append({
            "id": row["activity"], "point": row["destination"], "minutes": minutes,
            "meters": meters, "checked": date.fromisoformat(row["checked"]).isoformat(), "source": source,
        })
    for camp in records:
        if camp.get(field_name):
            camp[field_name].sort(key=lambda link: (link["minutes"], link["meters"], link["id"]))


def main():
    sources = list(read_sources())
    sources_by_id = {source["id"]: source for source in sources}
    formats = {}
    for row in read_table(DATA / "apify-formats.tsv", ("url", "format")):
        key = apify_key(row["url"])
        if not key or key in formats or row["format"] not in {"video", "photo", "carousel"}:
            raise ValueError(f"Invalid post media entry: {row['url']}")
        formats[key] = row["format"]
    for source in sources:
        if media := formats.get(apify_key(source["url"])):
            source["postFormat"] = media
    if len(sources_by_id) != len(sources):
        raise ValueError("Duplicate source ID")
    map_refs = json.loads((DATA / "route-map-sources.json").read_text(encoding="utf-8"))
    route_maps = set(map_refs)
    if len(route_maps) != len(map_refs) or not route_maps <= sources_by_id.keys():
        raise ValueError("Unknown or repeated external route map")
    points = {}
    for point in read_table(DATA / "map-points.tsv", POINT_FIELDS):
        key = point.pop("id")
        coords = [float(point.pop(field)) for field in ("lat", "lon")]
        if key in points or point["source"] not in sources_by_id or not (5 <= coords[0] <= 15.1 and -88 <= coords[1] <= -77):
            raise ValueError(f"Invalid map point {key}")
        points[key] = {**point, "coords": coords}

    lines = {}
    for path in sorted(DATA.glob("route-lines*.json")):
        entries = json.loads(path.read_text(encoding="utf-8"))
        if overlap := lines.keys() & entries.keys():
            raise ValueError(f"Duplicate route geometry: {', '.join(sorted(overlap))}")
        lines.update(entries)
    photos = json.loads((DATA / "photos.json").read_text())
    point_photos = {}
    for key, photo in photos.items():
        file = photo.get("file", "")
        if (
            not isinstance(file, str) or Path(file).name != file
            or not (ROOT / "public" / "photos" / file).is_file()
            or any(not photo.get(field) for field in ("alt", "caption", "author", "license"))
            or any(urlsplit(photo.get(field, "")).scheme != "https" for field in ("original", "licenseUrl"))
        ):
            raise ValueError(f"Missing image or photo credit for {key}")
        if point := photo.get("point"):
            if point not in points or point in point_photos:
                raise ValueError(f"Unknown or repeated photo assignment for {point}")
            point_photos[point] = photo
    for point, photo in point_photos.items():
        points[point]["photo"] = photo
    media_path = DATA / "card-media.json"
    media_edits = json.loads(media_path.read_text(encoding="utf-8")) if media_path.exists() else {}
    dossiers = {}
    for path in sorted(DATA.glob("dossiers*.json")):
        for key, dossier in json.loads(path.read_text()).items():
            if key in dossiers:
                raise ValueError(f"Duplicate dossier for {key}")
            if "profile" in dossier:
                profile = dossier["profile"]
                valid_numbers = all(
                    type(profile[name]) is int and profile[name] >= (1 if name == "minutes" else 0)
                    for name in ("gain", "drop", "minutes") if name in profile
                )
                if (
                    not valid_numbers or "gain" not in profile
                    or profile.get("source") not in sources_by_id
                    or profile["source"] != dossier.get("track")
                    or ("shape" in profile and profile["shape"] not in {"loop", "return", "oneway"})
                    or ("terrain" in profile and not profile["terrain"].strip())
                ):
                    raise ValueError(f"Invalid trail profile for {key}")
            if "accessNotice" in dossier:
                access = dossier["accessNotice"]
                if not (access["title"].strip() and access["text"].strip() and access["sources"]
                        and all(ref in sources_by_id for ref in access["sources"])):
                    raise ValueError(f"Invalid access notice for {key}")
            for field, refs in media_edits.get(key, {}).items():
                if field not in {"photos", "videos", "galleries"} or not isinstance(refs, list):
                    raise ValueError(f"Invalid media field for {key}: {field}")
                dossier[field] = list(dict.fromkeys([*dossier.get(field, []), *refs]))
            dossier["stops"] = [
                {**stop, **points[stop["point"]]} for stop in dossier.get("stops", [])
            ]
            if "photos" in dossier:
                photo_ids = dossier["photos"]
                if len(photo_ids) != len(set(photo_ids)) or any(photo not in photos for photo in photo_ids):
                    raise ValueError(f"Unknown or repeated photo for {key}")
                dossier["photos"] = [photos[photo] for photo in photo_ids]
            for field in ("videos", "galleries"):
                media = dossier.get(field, [])
                if len(media) != len(set(media)) or any(source not in sources_by_id for source in media):
                    raise ValueError(f"Unknown or repeated {field} source for {key}")
            if track := dossier.get("track"):
                if kind := external_route_kind(sources_by_id[track], route_maps):
                    dossier["trackKind"] = kind
            dossiers[key] = dossier
    if unknown_media := media_edits.keys() - dossiers.keys():
        raise ValueError(f"Media for unknown dossiers: {', '.join(sorted(unknown_media))}")
    gallery_ids = {ref for dossier in dossiers.values() for ref in dossier.get("galleries", [])}

    records = list(read_records())
    guides = [
        {key: feed[key] for key in ("name", "url", "language", "focus")}
        for feed in json.loads((DATA / "feeds.json").read_text()) if "language" in feed
    ]
    metadata = json.loads((DATA / "snapshot.json").read_text())
    aliases = metadata.get("recordAliases", {})
    record_ids = {row["id"] for row in records}
    outing_details = read_outing_details(sources_by_id, points, record_ids)
    if any(legacy in record_ids or target not in record_ids for legacy, target in aliases.items()):
        raise ValueError("Record aliases must point directly to an existing different record")
    social = build_social(sources_by_id, record_ids, aliases)
    social_matches = social.pop("matches")
    for legacy, target in aliases.items():
        if posts := social_matches.get(legacy):
            current = social_matches.setdefault(target, [])
            current.extend(post for post in posts if post not in current)
    check_path = DATA / "checks.tsv"
    checked_by_record = {
        check["id"]: check["checked"]
        for check in read_table(check_path, ("id", "checked"))
    } if check_path.exists() else {}
    known_records = set()
    for record in records:
        key = record["id"]
        if key in known_records or record["region"] not in REGIONS:
            raise ValueError(f"Invalid ID or region for {key}")
        known_records.add(key)
        if not record["sources"] or any(src not in sources_by_id for src in record["sources"]):
            raise ValueError(f"Unknown or missing source for {key}")
        record["checked"] = checked_by_record.get(key, metadata["checked"])
        record["posts"] = social_matches.get(key, [])
        record.update(outing_details.get(key, {}))
        if (bike := record.get("bikeAccess", {})).get("kind") == "restricted":
            if "stage" in bike:
                stages = {stage["day"]: stage for stage in record.get("stages", [])}
                stage = stages.get(bike["stage"])
                if not stage or not set(bike["sources"]).intersection(stage.get("sources", [])):
                    raise ValueError(f"Missing stage-specific e-bike restriction: {key}")
            elif "ebike" in record["activities"]:
                raise ValueError(f"Restricted trail offered for e-bikes: {key}")
        if dossier := dossiers.get(key):
            if "nearby" in dossier:
                dossier["nearby"] = [aliases.get(link, link) for link in dossier["nearby"]]
            record["dossier"] = dossier
            reusable_media(record, sources_by_id, gallery_ids)
        if reports := report_sources(record, sources_by_id):
            record["reportSources"] = reports
    social["overview"]["placesWithPostLinks"] = sum(bool(record["posts"]) for record in records)
    if unknown_checks := checked_by_record.keys() - known_records:
        raise ValueError(f"Unknown records with check dates: {', '.join(sorted(unknown_checks))}")
    if unknown_dossiers := dossiers.keys() - known_records:
        raise ValueError(f"Unknown records with dossiers: {', '.join(sorted(unknown_dossiers))}")
    for record in records:
        map_points = {stop["point"] for stop in record.get("dossier", {}).get("stops", [])}
        for estimate in record.get("drive", {}).values():
            if estimate["point"] not in map_points:
                raise ValueError(f"Driving destination is missing from the map for {record['id']}")
        for stage in record.get("stages", []):
            stage["stops"] = [aliases.get(stop, stop) for stop in stage["stops"]]
            for stop in stage["stops"]:
                if stop not in known_records or stop == record["id"]:
                    raise ValueError(f"Unknown or circular stop {stop} in {record['id']}")
            if "points" in stage:
                ids = stage["points"]
                if not isinstance(ids, list) or not ids or len(set(ids)) != len(ids) or not set(ids) <= map_points:
                    raise ValueError(f"Invalid map points for day {stage['day']} in {record['id']}")
        if any("segments" in stage for stage in record.get("stages", [])):
            route = lines[record["dossier"]["line"]]
            ordered = []
            for stage in record["stages"]:
                for segment in stage.get("segments", []):
                    if not set(lines[segment]["points"]) <= set(stage.get("points", [])):
                        raise ValueError(f"Unmapped stop on day {stage['day']} in {record['id']}")
                    ordered.append(segment)
            if ordered != route["stages"]:
                raise ValueError(f"Daily route segments out of order in {record['id']}")
    attach_services(lines, sources_by_id,
                    read_table(DATA / "road-services.tsv", SERVICE_FIELDS),
                    read_table(DATA / "road-service-links.tsv", LINK_FIELDS))
    attach_route_areas(records)
    attach_trip_variants(records, sources_by_id)
    attach_camp_trips(records)
    attach_camp_links(records, sources_by_id)
    attach_camp_links(records, sources_by_id, lodging=True)
    attach_stop_media(records, dossiers)
    attach_post_index(social, records, sources_by_id, formats)
    attach_travel_ideas(social, records, sources_by_id)
    attach_public_checks(
        social,
        read_table(DATA / "public-post-checks.tsv", ("platform", "id", "checked", "status", "credited", "topics")),
        read_table(DATA / "public-profile-notes.tsv", ("profile", "checked", "note")),
    )
    out = ROOT / "public" / "atlas.json"
    out.write_text(json.dumps({
        "checked": metadata["checked"], "records": records, "recordAliases": aliases,
        "sources": sources_by_id, "social": social, "lines": lines, "guides": guides,
        "closedPlaces": read_closed_places(records, sources_by_id),
    }, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{len(records)} records, {len(sources)} sources, {len(social.get('profiles', []))} social profiles")


if __name__ == "__main__":
    main()
