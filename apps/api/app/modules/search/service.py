"""Search rules: query normalisation and Devanagari / Romanized / English expansion.

Query parsing is pure. Since N3 this module also stores searches that found nothing and the
synonyms admins add for them; `admin_synonyms` hands those to `parse_query`. The catalogue
service applies the expanded terms to
products (`catalog.service.list_products` and `catalog.service.suggest`), so this module never
imports the catalogue and there is no import cycle.

The synonym table mirrors the product-type vocabulary in `scripts/generate_catalog.py`
(AGENTS.md 8.5: a small transliteration table, tested with a fixed word list).
"""

import re
import time
import unicodedata
import uuid
from collections.abc import Mapping
from dataclasses import dataclass

from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import ConflictError, NotFoundError
from app.modules.search.departments import department_of
from app.modules.search.models import SearchMiss, SearchSynonym
from app.modules.search.spelling import fold

MAX_QUERY_LENGTH = 80
MAX_TOKENS = 5
# They hold a search together ("keta ko jutta", "shoes for boys") and are in few product names.
LITTLE_WORDS = frozenset(
    ["ko", "ka", "ki", "lai", "ra", "for", "and", "the", "को", "का", "की", "लाई", "र"]
)

# Each group lists words that mean the same thing: Nepali (Devanagari), English and the
# Romanized Nepali spellings people type. Searching any word also searches the others.
SYNONYM_GROUPS: tuple[tuple[str, ...], ...] = (
    ("मोबाइल", "phone", "mobile", "mobail"),
    ("ल्यापटप", "laptop", "lyaptop"),
    ("ट्याब्लेट", "tablet", "tab"),
    ("इयरबड्स", "earbuds", "earphone", "airpods"),
    ("हेडफोन", "headphone", "headset"),
    ("चार्जर", "charger", "charjar"),
    ("पावर बैंक", "powerbank", "power bank"),
    ("तार / केबल", "तार", "केबल", "cable", "taar", "data cable"),
    ("माउस", "mouse"),
    ("किबोर्ड", "keyboard"),
    ("स्पिकर", "speaker", "bluetooth speaker"),
    ("स्मार्ट घडी", "smartwatch", "smart ghadi"),
    ("टिभी", "tv", "television", "tibi"),
    ("फ्रिज", "fridge", "refrigerator"),
    ("वासिङ मेसिन", "washing machine", "lugaa dhune machine"),
    ("राइस कुकर", "rice cooker", "bhat pakaune"),
    ("केतली", "kettle", "ketali"),
    ("हिटर", "heater", "room heater"),
    ("पंखा", "fan", "pankha"),
    ("इस्त्री", "iron", "istri"),
    ("मिक्सर", "mixer", "grinder", "mixi"),
    ("इन्डक्सन चुलो", "induction", "chulo"),
    ("फेसवास", "facewash", "face wash"),
    ("क्रिम", "cream", "krim", "moisturizer"),
    ("स्याम्पु", "shampoo", "syampu"),
    ("साबुन", "soap", "sabun"),
    ("अत्तर / परफ्युम", "अत्तर", "परफ्युम", "perfume", "attar", "body spray"),
    ("लिपस्टिक", "lipstick"),
    ("सनस्क्रिन", "sunscreen", "sunblock"),
    ("ट्रिमर", "trimmer", "shaver"),
    ("डाइपर", "diaper", "daipar"),
    ("खेलौना", "toy", "khelauna"),
    ("बच्चाको खाना", "baby food", "cerelac"),
    ("चाउचाउ", "noodles", "chauchau", "chau chau"),
    ("चिया", "tea", "chiya"),
    ("चामल", "rice", "chamal"),
    ("तेल", "oil", "tel", "cooking oil"),
    ("दाल", "lentils", "dal"),
    ("मसला", "मसाला", "spices", "masala"),
    ("बिस्कुट", "biscuit", "biskut"),
    ("मह", "honey", "maha"),
    ("कुकुरको खाना", "pet food", "dog food", "kukur"),
    ("तन्ना", "bedsheet", "tanna"),
    ("कम्बल / सिरक", "कम्बल", "सिरक", "blanket", "kambal", "sirak"),
    ("भाँडाकुँडा", "cookware", "bhanda", "pan"),
    ("प्रेसर कुकर", "pressure cooker", "kukar"),
    ("बोतल", "bottle", "botal", "water bottle"),
    ("बत्ती", "lamp", "batti", "light"),
    ("कुर्ता", "kurta", "kurtha"),
    ("सारी", "saree", "sari"),
    ("ड्रेस", "dress"),
    ("ह्यान्डब्याग", "झोला", "ब्याग", "handbag", "bag", "jhola"),
    ("चप्पल", "sandal", "chappal"),
    ("टिसर्ट", "tshirt", "t-shirt", "tisart"),
    ("सर्ट", "shirt", "sart"),
    ("जिन्स", "jeans", "pant"),
    ("ज्याकेट", "jacket", "jyaket"),
    ("जुत्ता", "shoes", "juta", "jutta"),
    ("घडी", "watch", "ghadi"),
    ("झोला / ब्याग", "झोला", "ब्याग", "backpack", "bag", "jhola"),
    ("चस्मा", "sunglasses", "chasma"),
    ("गहना", "jewellery", "gahana"),
    ("व्यायाम सामान", "fitness", "gym", "exercise"),
    ("फुटबल", "football", "futbal"),
    ("क्रिकेट", "cricket", "bat"),
    ("साइकल", "cycle", "bicycle", "saikal"),
    ("हेल्मेट", "helmet"),
    ("बाइक सामान", "bike accessory", "bike", "motorbike", "baik"),
    ("गाडी सामान", "car accessory", "car", "gadi"),
    ("किताब", "book", "kitab"),
    ("स्टेसनरी", "stationery", "copy", "pen"),
    ("ढाका टोपी", "टोपी", "topi", "dhaka topi", "cap"),
    ("हस्तकला", "handicraft", "hastakala"),
    ("पश्मिना", "pashmina", "shawl", "sal"),
    ("सिंगिङ बाउल", "singing bowl", "bowl"),
    ("खुकुरी", "khukuri", "khukri"),
    # Words shoppers use that are not product types.
    ("नेपाली", "nepali", "nepal", "local"),
    ("सस्तो", "sasto", "cheap"),
)

# Names of other things, which a search for the word alone does not mean.
OTHER_THINGS = {"rice cooker": "rice", "bean bag": "bag"}

# By spelling (see spelling.py), so that every way to write a word finds its group.
_INDEX: dict[str, frozenset[str]] = {}
for _group in SYNONYM_GROUPS:
    for _word in _group:
        _INDEX[fold(_word)] = _INDEX.get(fold(_word), frozenset()) | frozenset(_group)
_PHRASES = sorted((word.split() for word in _INDEX if " " in word), key=len, reverse=True)


@dataclass(frozen=True)
class SearchQuery:
    """`tokens` are what the shopper typed; `expansions[i]` are all terms that satisfy token i,
    the typed one first.
    A product matches when every token is satisfied by at least one of its expansions."""

    text: str
    tokens: tuple[str, ...]
    expansions: tuple[tuple[str, ...], ...]

    @property
    def is_empty(self) -> bool:
        return not self.tokens

    @property
    def not_meant(self) -> tuple[str, ...]:
        """Things whose name has the word that was searched for, and that are something else."""
        if len(self.tokens) != 1:
            return ()
        terms = self.expansions[0]
        return tuple(t for t, word in OTHER_THINGS.items() if word in terms and t not in terms)


def normalize(text: str) -> str:
    """NFC (so composed and decomposed Devanagari compare equal), lower case, single spaces,
    "men" for "men's", and no invisible joiners, which would split a word."""
    text = unicodedata.normalize("NFC", text).lower()
    text = re.sub(r"['\u2019]s\b|[\u200c\u200d]", "", text)
    text = re.sub(r"[^\w\sऀ-ॿ-]", " ", text)  # keep letters, digits, Devanagari, -
    return re.sub(r"\s+", " ", text).strip()[:MAX_QUERY_LENGTH]


def _one_or_many(token: str) -> set[str]:
    """ "shoes" and "shoe", "phones" and "phone"."""
    return {token, token[:-1]} if len(token) > 3 and token.endswith("s") else {token}


def is_a_word(token: str, extra: Mapping[str, frozenset[str]]) -> bool:
    """The tables know it, so it is not a mistake, also when the shop has nothing of the kind."""
    known = any(fold(one) in _INDEX or one in extra for one in _one_or_many(token))
    return known or department_of(token) is not None


def _synonyms(token: str, extra: Mapping[str, frozenset[str]]) -> tuple[str, ...]:
    candidates = _one_or_many(token)
    found: set[str] = set(candidates)
    for candidate in candidates:
        found |= _INDEX.get(fold(candidate), frozenset())
        found |= extra.get(candidate, frozenset())
    return (token, *sorted(found - {token}))


def _find(phrase: list[str], words: list[str]) -> int | None:
    """Where the words of the phrase stand together."""
    size = len(phrase)
    return next((i for i in range(len(words) - size + 1) if words[i : i + size] == phrase), None)


def parse_query(text: str | None, extra: Mapping[str, frozenset[str]] | None = None) -> SearchQuery:
    """`extra`: admin synonyms (term -> what it also means), from `admin_synonyms`."""
    extra = extra or {}
    clean = normalize(text or "")
    if not clean:
        return SearchQuery(text="", tokens=(), expansions=())

    # Multi-word synonyms ("rice cooker", "dhaka topi") are matched before splitting.
    tokens: list[str] = []
    expansions: list[tuple[str, ...]] = []
    rest = clean.split()
    for phrase in _PHRASES:
        while (at := _find(phrase, [fold(word) for word in rest])) is not None:
            typed = " ".join(rest[at : at + len(phrase)])
            del rest[at : at + len(phrase)]
            tokens.append(typed)
            expansions.append(_synonyms(typed, extra))
    telling = [token for token in rest if token not in LITTLE_WORDS]
    for token in telling if telling or tokens else rest:
        if token not in tokens:
            tokens.append(token)
            expansions.append(_synonyms(token, extra))
    return SearchQuery(
        text=clean,
        tokens=tuple(tokens[:MAX_TOKENS]),
        expansions=tuple(expansions[:MAX_TOKENS]),
    )


# --- Misses and admin synonyms (Nepal roadmap N3) ----------------------------------------------

MAX_PHONE_DIGITS = 6  # 7 or more digits may be a phone number: never stored
SYNONYM_CACHE_SECONDS = 60
_synonym_cache: tuple[float, dict[str, frozenset[str]]] | None = None


class SynonymExistsError(ConflictError):
    code = "synonym_exists"
    title = "That word already has synonyms. Remove it first to change them."


class SynonymNotFoundError(NotFoundError):
    code = "synonym_not_found"
    title = "That synonym does not exist."


def record_miss(session: Session, text: str | None) -> None:
    """Count a search that found nothing. Possible phone numbers are dropped."""
    query = normalize(text or "")
    if not query or sum(ch.isdigit() for ch in query) > MAX_PHONE_DIGITS:
        return
    stmt = insert(SearchMiss).values(query=query, count=1)
    session.execute(
        stmt.on_conflict_do_update(
            index_elements=[SearchMiss.query],
            set_={"count": SearchMiss.count + 1, "last_seen": func.now()},
        )
    )
    session.commit()


def top_misses(session: Session, limit: int = 50) -> list[SearchMiss]:
    return list(
        session.scalars(
            select(SearchMiss)
            .order_by(SearchMiss.count.desc(), SearchMiss.last_seen.desc())
            .limit(limit)
        )
    )


def list_synonyms(session: Session) -> list[SearchSynonym]:
    return list(session.scalars(select(SearchSynonym).order_by(SearchSynonym.term)))


def admin_synonyms(session: Session) -> dict[str, frozenset[str]]:
    """Admin synonyms as term -> expansions, cached for a minute (cleared on every change)."""
    global _synonym_cache
    now = time.monotonic()
    if _synonym_cache is None or now - _synonym_cache[0] > SYNONYM_CACHE_SECONDS:
        rows = session.execute(select(SearchSynonym.term, SearchSynonym.expands_to)).all()
        _synonym_cache = (now, {t: frozenset([t, *e]) for t, e in rows})
    return _synonym_cache[1]


def clear_synonym_cache() -> None:
    """Call after a synonym change is committed, so the next search sees it."""
    global _synonym_cache
    _synonym_cache = None


def add_synonym(
    session: Session, term: str, expands_to: list[str], created_by: uuid.UUID | None
) -> SearchSynonym:
    clean = normalize(term)
    words = sorted({w for w in (normalize(e) for e in expands_to) if w and w != clean})
    row = SearchSynonym(term=clean, expands_to=words, created_by=created_by)
    session.add(row)
    try:
        session.flush()
    except IntegrityError as exc:
        session.rollback()
        raise SynonymExistsError() from exc
    return row


def remove_synonym(session: Session, synonym_id: uuid.UUID) -> str:
    """Delete a synonym; returns its term for the audit log."""
    row = session.get(SearchSynonym, synonym_id)
    if row is None:
        raise SynonymNotFoundError()
    term = row.term
    session.execute(delete(SearchSynonym).where(SearchSynonym.id == synonym_id))
    return term
