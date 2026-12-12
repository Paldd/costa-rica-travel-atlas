"""Find editorial leads without exporting captions, snippets or new handles."""

import csv
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

from import_social import normalized, recurring_names
from review_social_posts import COMMON_NAMES, GENERIC_PLACES, NAME_BOUNDARIES, PLACE_NAME

# A match only puts a link in the review queue. Never use these hints as proof
# of authorship, availability or a visit to an attraction.
LOCAL_NAMES = {
    "dota-jaboncillo-laguna-bruja": ("laguna de la bruja", "laguna jaboncillo"),
    "atirro-quijote-camp": ("finca quijote", "quijote experiencia rural"),
    "sanramon-salto-victoria-7": ("salto la victoria",),
    "zapaton-rey-princesa": ("el rey y la princesa", "cataratas el rey"),
    "mastatal-iguana-chocolate": ("la iguana chocolate",),
    "suenos-bosque-savegre-family-stay": ("sueños del bosque lodge",),
}
GENERIC = COMMON_NAMES | GENERIC_PLACES | {
    "costa rica", "puerto viejo", "la fortuna", "san jose", "san ramon",
    "ticos a pata", "costa rica mochilera", "hiking tiquicia", "senderismo costa rica",
    "playas del coco", "w costa rica", "costa rica guides", "ticos a pie",
    "santa teresa", "san gerardo de dota", "puerto viejo de talamanca",
}
LABELS = ("card", "place", "topic")
TAG = re.compile(r"(?<!\w)[#@]([\w.]+)")
WORD = re.compile(r"[a-z0-9]+")


def words(value):
    return WORD.findall(normalized(unicodedata.normalize("NFKC", value)))


def mentions_place(caption):
    for hit in PLACE_NAME.finditer(unicodedata.normalize("NFKC", caption)):
        tokens = words(hit.group())
        if (len(tokens) >= 2 and tokens[-1] not in NAME_BOUNDARIES
                and " ".join(tokens) not in GENERIC):
            return True
    return False


class PlaceLeads:
    """Match whole local names, including a single joined hashtag or handle."""

    def __init__(self, records):
        names = defaultdict(set)
        tags = defaultdict(set)
        for row in records:
            if row["kind"] not in {"place", "trail"}:
                continue
            key = row["id"]
            for term in (*recurring_names(row), *LOCAL_NAMES.get(key, ())):
                phrase = tuple(words(term))
                if not 2 <= len(phrase) <= 10 or " ".join(phrase) in GENERIC:
                    continue
                names[phrase].add(key)
                tags["".join(phrase)].add(key)
        # Reject a shared starting point rather than picking one of its routes.
        self.names = {phrase: next(iter(ids)) for phrase, ids in names.items() if len(ids) == 1}
        self.tags = {tag: next(iter(ids)) for tag, ids in tags.items() if len(ids) == 1}
        self.sizes = sorted({len(phrase) for phrase in self.names})

    def matches(self, caption):
        tokens = words(caption)
        found = set()
        for n in self.sizes:
            for start in range(len(tokens) - n + 1):
                key = self.names.get(tuple(tokens[start:start+n]))
                if key:
                    found.add(key)
        for tag in TAG.findall(caption):
            key = self.tags.get("".join(words(tag)))
            if key:
                found.add(key)
        return sorted(found)

    def candidate(self, post, receipt, caption):
        network, code, checked, status, credited, topics = receipt
        if status != "read" or post["places"]:
            return None
        ids = self.matches(caption)
        if ids:
            reason = "card"
        elif mentions_place(caption):
            reason = "place"
        elif topics != "-":
            reason = "topic"
        else:
            return None
        return (network, code, checked, reason, ",".join(ids) or "-", topics,
                "matched" if credited != "-" else "unconfirmed")


def write_leads(path: Path, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as out:
        writer = csv.writer(out, delimiter="\t", lineterminator="\n")
        writer.writerow(("network", "post", "checked", "reason", "cards", "topics", "ranked_byline"))
        writer.writerows(sorted(rows, key=lambda row: (LABELS.index(row[3]), row[:2])))
    counts = Counter(row[3] for row in rows)
    print("Unlinked posts for review:", ", ".join(f"{label}={counts[label]}" for label in LABELS))
