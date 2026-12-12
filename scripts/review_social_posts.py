"""Compare public post exports with the atlas, without fetching or publishing posts."""

import argparse
import csv
import json
import re
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlsplit

from build_catalog import DATA, POST_FIELDS, read_records, read_sources, read_table
from import_social import normalized, recurring_names


INSTAGRAM_LINK = re.compile(r"/(?:[A-Za-z0-9_.]+/)?(?:p|reel|reels|tv)/([A-Za-z0-9_-]{7,16})(?:/embed)?/?$")
PLACE_NAME = re.compile(
    r"\b(?i:cataratas?|finca|cerro|playa|sendero|mirador|laguna|pozas?|río|bahía|reserva|camping|parque nacional|sabanas?|cañón|volcán)"
    r"[ \t]+(?:(?:de[ \t]+(?:la[ \t]+|los[ \t]+|las[ \t]+)?|del[ \t]+|[Ll]a[ \t]+|[Ll]os[ \t]+|[Ll]as[ \t]+|[Ee]l[ \t]+))?"
    r"[A-ZÁÉÍÓÚÜÑ][\w'’-]+"
    r"(?:[ \t]+(?:(?:de|del|al)[ \t]+)?[A-ZÁÉÍÓÚÜÑ][\w'’-]+){0,3}"
)
COMMON_NAMES = {"rio celeste", "playa hermosa", "playa negra", "playa blanca", "cerro cruz"}
NAME_BOUNDARIES = {"el", "la", "los", "las", "un", "una", "al", "de", "del", "para", "the", "fechas"}
GENERIC_PLACES = {"reserva natural", "parque nacional", "finca de cacao"}
TOPICS = {
    "rooftent": r"tienda (?:de|en el) techo|(?:roof ?top|roof|car top) tent|rooftoptent|overland(?:ing)?",
    "camping": r"acamp\w*|camping|campamentos?|glamping|campsites?|campervans?",
    "hiking": r"sendero\w*|senderismo|caminata\w*|hike|hiking|trekking|trail ?running",
    "cycling": r"ciclismo|bicicleta\w*|gravel|mtb|ebike|e-bike|mountain bik\w*",
    "paddle": r"pack ?raft\w*|rafting|kayak\w*|paddle ?board\w*|sup",
    "surf": r"surf|surfea\w*|surf(?:ing|ers?|boards?|istas?|ear)",
    "fishing": r"pesca|pescar|fishing",
    "ebike": r"e[-‐‑ ]?bikes?|e[-‐‑ ]?mtb|bicicletas? electricas?|electric mountain bik\w*",
    "scuba": r"buce\w*|scuba|diving|dived?|dives|divemasters?|liveaboards?",
    "snorkel": r"esnorquel|snorkel\w*",
    "boat": r"lanchas?|embarcaciones?|ferr(?:y|ies|is)|catamaran\w*|boats?|pangas?|liveaboards?",
    "border": r"fronteras?|puestos? migratorios?|border crossings?|land border",
    "thermal": r"termales?|aguas calientes|hot springs?",
    "trailrun": r"trail[- ]?run\w*|expedition trail|ultratrail|carreras? (?:de montana|multi etapa)",
    "utv": r"utvs?|side[- ]by[- ]sides?|bugg(?:y|ies)|cuadraciclos?|atvs?",
    "offroad": r"4x4|todo terreno|off[- ]?road\w*",
    "farm": r"fincas?|coffee (?:tours?|farms?)|haciendas?|agroturismo|farm tours?",
    "coffee": r"cafecito|cafetales?|coffee (?:tours?|farms?|plantations?)|tour de cafe",
    "beach": r"playas?|beach(?:es)?|arena blanca|arena negra",
    "falls": r"cataratas?|cascadas?|waterfalls?",
    "horse": r"cabalgatas?|caballos?|horseback|horse riding",
    "canopy": r"canop[yíi]|zip[- ]?lines?|tirolesas?|puentes colgantes|hanging bridges",
    "wildlife": r"fauna|wildlife|avistamiento|aves|birdwatching|birding|perezosos?|tortugas?|ballenas?|whales?|turtles?",
    "bio": r"biolumini?scen\w*|bioluminescen\w*",
    "family": r"ninos|ninas|peques|children|kids|family[- ]friendly",
}
HOSTS = {
    "Instagram": {"instagram.com", "www.instagram.com"},
    "Facebook": {"facebook.com", "www.facebook.com", "m.facebook.com", "web.facebook.com"},
}


def site_url(value, platform):
    if not isinstance(value, str):
        return None
    try:
        url = urlsplit(value)
    except ValueError:
        return None
    if url.scheme == "https" and url.hostname in HOSTS[platform] and not url.username and not url.password:
        return url
    return None


def profile_key(value, platform):
    url = site_url(value, platform)
    if url is None:
        return None
    path = url.path.strip("/").casefold()
    if platform == "Instagram":
        return path.removeprefix("_u/").split("/")[0]
    if path.startswith("people/") and path.rsplit("/", 1)[-1].isdigit():
        return f"profile.php?id={path.rsplit('/', 1)[-1]}"
    if path == "profile.php":
        profile_id = parse_qs(url.query).get("id", [""])[0]
        return f"profile.php?id={profile_id}" if profile_id.isdigit() else None
    return path


def publication(value, platform, post_id=""):
    url = site_url(value, platform)
    if url is None:
        return None
    if platform == "Instagram":
        code = INSTAGRAM_LINK.fullmatch(url.path)
        if code:
            return code[1], f"https://www.instagram.com/p/{code[1]}/"
    elif any(part in url.path for part in ("/posts/", "/reel/", "/videos/")):
        path = url.path.rstrip("/")
        return str(post_id or path), "https://www.facebook.com" + path
    elif url.path in {"/permalink.php", "/story.php", "/photo.php"}:
        params = {key: values[0] for key, values in parse_qs(url.query).items()
                  if key in {"story_fbid", "id", "fbid"}}
        if "story_fbid" in params or "fbid" in params:
            return str(post_id or params.get("story_fbid", params.get("fbid"))), (
                "https://www.facebook.com" + url.path + "?" + urlencode(sorted(params.items()))
            )
    return None


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


CR_TIME = timezone(timedelta(hours=-6))


def publication_date(value):
    try:
        if isinstance(value, str):
            stamp = datetime.fromisoformat(value.replace("Z", "+00:00"))
            if stamp.tzinfo is not None:
                stamp = stamp.astimezone(CR_TIME)
            return stamp.date().isoformat()
        if isinstance(value, (int, float)) and not isinstance(value, bool):
            return datetime.fromtimestamp(value, tz=CR_TIME).date().isoformat()
    except (ValueError, OverflowError, OSError):
        return None
    return None


def instagram_authors(item):
    """Respect the credited author. A requested feed or a mention is not a byline."""
    owner = item.get("ownerUsername")
    collaborators = item.get("coauthorProducers")
    return ([f"https://www.instagram.com/{owner}/"] if isinstance(owner, str) and owner else [],
            [f"https://www.instagram.com/{p['username']}/"
             for p in (collaborators if isinstance(collaborators, list) else [])
             if isinstance(p, dict) and isinstance(p.get("username"), str) and p["username"]])


def input_rows(paths, platform):
    for path in paths:
        data = read_json(path)
        if not isinstance(data, list):
            raise ValueError(f"Expected a JSON array of dataset items in {path}")
        for item in data:
            if not isinstance(item, dict):
                raise ValueError(f"Expected dataset objects in {path}")
            origins = [item.get("inputUrl"), item.get("pageUrl"), item.get("facebookUrl")]
            collaborators = []
            if platform == "Instagram":
                authors, collaborators = instagram_authors(item)
                if authors or collaborators:
                    origins = authors
            link = item.get("url") or item.get("postUrl")
            text = item.get("caption") if platform == "Instagram" else item.get("text")
            yield (origins, link, text, item.get("time") or item.get("timestamp"),
                   item.get("postId"), bool(item.get("error")), collaborators)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sample", type=Path, help="Local public profile sample used by import_social.py")
    parser.add_argument("--instagram", type=Path, action="append", default=[], help="JSON export from Instagram Post Scraper")
    parser.add_argument("--facebook", type=Path, action="append", default=[], help="JSON export from Facebook Posts Scraper")
    for network in ("instagram", "facebook"):
        parser.add_argument(f"--expect-{network}", type=int, help="Final totalItemCount over the supplied exports")
    parser.add_argument("--embeds", type=Path, help="Local caption report from read_native_embeds.py")
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--link-index", type=Path, help="Export dated Apify links and topic flags without captions")
    args = parser.parse_args()
    if not (args.sample or args.instagram or args.facebook or args.embeds):
        parser.error("Supply a source via --sample, --instagram, --facebook or --embeds")
    if args.link_index and (args.sample or args.embeds or args.link_index == args.out):
        parser.error("The Apify link index requires only actor exports and its own output file")

    profiles = read_json(DATA / "social-coverage.json")["profiles"]
    profile_index = {(p["platform"], profile_key(p["url"], p["platform"])): p["url"] for p in profiles}
    platform_by_profile = {profile["url"]: profile["platform"] for profile in profiles}
    known_sources = {row["id"]: row["url"] for row in read_sources()}
    registered = {}
    for receipt in read_table(DATA / "public-posts.tsv", POST_FIELDS):
        platform = platform_by_profile[receipt["profile"]]
        if resolved := publication(known_sources[receipt["source"]], platform):
            registered[platform, resolved[1]] = receipt["profile"]
    per_profile = {
        p["url"]: {"platform": p["platform"], "posts": set(), "textPosts": set(), "newPosts": set(), "dates": set(),
                   "coauthored": set(), "errors": 0}
        for p in profiles
    }
    posts = {}
    skipped = Counter()

    def add(platform, origins, link, caption, timestamp=None, post_id=None, error=False, collaborators=()):
        possible_keys = ((platform, profile_key(origin, platform)) for origin in origins)
        profile = next((profile_index[key] for key in possible_keys if key in profile_index), None)
        if error:
            skipped["providerErrors"] += 1
            if profile:
                per_profile[profile]["errors"] += 1
            return
        resolved = publication(link, platform, post_id)
        if not resolved:
            skipped["withoutDirectPublication"] += 1
            return
        coauthors = {profile_index[key] for origin in collaborators
                     if (key := (platform, profile_key(origin, platform))) in profile_index}
        coauthors.discard(profile)
        if not profile and not coauthors:
            skipped["withoutRankedProfile"] += 1
            return

        identifier, url = resolved
        key = platform, identifier
        caption = caption.strip() if isinstance(caption, str) else ""
        post = posts.setdefault(key, {"url": url, "caption": "", "profile": None,
                                     "coauthors": set(), "indexed": False})
        post["indexed"] |= (platform, url) in registered
        if published := publication_date(timestamp):
            post.setdefault("published", published)
        post["coauthors"].update(coauthors)
        if profile:
            post["profile"] = profile
        post["coauthors"].discard(post["profile"])
        if len(caption) > len(post["caption"]):
            post["caption"] = caption
        for contributor in coauthors | ({profile} if profile else set()):
            stats = per_profile[contributor]
            stats["posts"].add(key)
            if contributor in coauthors:
                stats["coauthored"].add(key)
            if not post["indexed"]:
                stats["newPosts"].add(key)
            if caption:
                stats["textPosts"].add(key)
            if published:
                stats["dates"].add(published)

    if args.sample:
        for row in read_json(args.sample):
            if row["platform"] == "ig":
                for item in row["posts"]:
                    add("Instagram", [row["profile"]], f'https://www.instagram.com/p/{item["code"]}/', item["text"])
    rows_read = {}
    for platform, paths in (("Instagram", args.instagram), ("Facebook", args.facebook)):
        count = 0
        for row in input_rows(paths, platform):
            count += 1
            add(platform, *row)
        expected = getattr(args, "expect_" + platform.lower())
        if expected is not None and count != expected:
            parser.error(f"{platform}: read {count} rows, expected {expected}. Check dataset pagination.")
        if paths:
            rows_read[platform] = count

    if args.embeds:
        for item in read_json(args.embeds)["items"]:
            if item["status"] != "read":
                continue
            platform = item["platform"]
            profile = profile_index.get((platform, item.get("owner")))
            if not item.get("owner") and not item.get("collaborators") and (resolved := publication(item["url"], platform)):
                profile = registered.get((platform, resolved[1]))
            collaborators = [profile_index[platform, key] for key in item.get("collaborators", [])
                             if (platform, key) in profile_index]
            add(platform, [profile], item["url"], item["caption"], item.get("published"), collaborators=collaborators)

    records = list(read_records())
    by_name = defaultdict(set)
    for record in records:
        for term in recurring_names(record):
            by_name[term].add(record["id"])
    known_names = {normalized(part.strip()) for record in records for part in record["native"].split("·")}
    patterns = re.compile(r"(?<!\w)(?:" + "|".join(map(re.escape, sorted(by_name, key=len, reverse=True))) + r")(?!\w)")
    topics = {topic: re.compile(r"\b(?:" + expression + r")\b") for topic, expression in TOPICS.items()}
    posts_by_topic = Counter()
    candidates = {}
    matches = []
    distinct_texts = set()

    for post in posts.values():
        caption = post["caption"]
        if not caption:
            continue
        text = normalized(" ".join(caption.split()))
        distinct_texts.add(text)
        record_ids = set().union(*(by_name[phrase] for phrase in patterns.findall(text)))
        post["topics"] = [topic for topic, pattern in topics.items() if pattern.search(text)]
        posts_by_topic.update(post["topics"])
        if record_ids:
            matches.append({"url": post["url"], "profile": post["profile"], "coauthors": sorted(post["coauthors"]),
                            "alreadyIndexed": post["indexed"], "cards": sorted(record_ids)})
        for name in {m.group() for m in PLACE_NAME.finditer(caption)}:
            words = name.split()
            while words and normalized(words[-1]) in NAME_BOUNDARIES:
                words.pop()
            if len(words) < 2:
                continue
            name = " ".join(words)
            name_key = normalized(name)
            if name_key in by_name or name_key in known_names or name_key in COMMON_NAMES or name_key in GENERIC_PLACES:
                continue
            item = candidates.setdefault(name_key, {"name": name, "publicationUrls": set(), "count": 0})
            if post["url"] not in item["publicationUrls"]:
                item["count"] += 1
                item["publicationUrls"].add(post["url"])

    if args.link_index:
        if any(not p.get("published") for p in posts.values()):
            parser.error("Every link in the public index needs a verified publication date")
        args.link_index.parent.mkdir(parents=True, exist_ok=True)
        with args.link_index.open("w", encoding="utf-8", newline="") as out:
            out.write("# original, published, Instagram author or Facebook feed, coauthors in ranking, has text, topics\n")
            writer = csv.writer(out, delimiter="\t", lineterminator="\n", quoting=csv.QUOTE_NONE)
            for post in sorted(posts.values(), key=lambda p: p["url"]):
                writer.writerow([post["url"], post["published"], post["profile"] or "-",
                                 ",".join(sorted(post["coauthors"])) or "-", int(bool(post["caption"])),
                                 ",".join(post.get("topics", [])) or "-"])

    result = {
        "datasetRows": rows_read,
        "uniquePosts": len(posts),
        "coauthorOnly": sum(not post["profile"] for post in posts.values()),
        "unindexedPosts": sum(not post["indexed"] for post in posts.values()),
        "withText": sum(bool(post["caption"]) for post in posts.values()),
        "distinctTexts": len(distinct_texts),
        "postsByTopic": dict(sorted(posts_by_topic.items())),
        "skippedRows": dict(skipped),
        "profiles": {
            url: {"platform": stats["platform"], "posts": len(stats["posts"]), "textPosts": len(stats["textPosts"]),
                  "coauthoredPosts": len(stats["coauthored"]),
                  "unindexedPosts": len(stats["newPosts"]),
                  "errorRows": stats["errors"],
                  "earliest": min(stats["dates"], default=None), "latest": max(stats["dates"], default=None)}
            for url, stats in per_profile.items()
        },
        "cardMatches": matches,
        "placeCandidates": [
            {"name": item["name"], "publicationCount": item["count"], "publicationUrls": sorted(item["publicationUrls"])[:5]}
            for item in sorted(candidates.values(), key=lambda item: (-item["count"], normalized(item["name"])))
        ],
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "datasetRows": rows_read, "coauthorOnly": result["coauthorOnly"],
        "uniquePosts": result["uniquePosts"], "unindexedPosts": result["unindexedPosts"],
        "withText": result["withText"], "distinctTexts": result["distinctTexts"],
        "profilesWithPosts": sum(bool(p["posts"]) for p in result["profiles"].values()),
        "cardMatches": len(matches), "placeCandidates": len(candidates), "skippedRows": dict(skipped),
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
