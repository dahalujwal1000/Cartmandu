"""Search rules: query normalisation and Devanagari / Romanized / English expansion.

Pure functions, no database access. The catalogue service applies the expanded terms to
products (`catalog.service.list_products` and `catalog.service.suggest`), so this module never
imports the catalogue and there is no import cycle.

The synonym table mirrors the product-type vocabulary in `scripts/generate_catalog.py`
(AGENTS.md 8.5: a small transliteration table, tested with a fixed word list).
"""

import re
import unicodedata
from dataclasses import dataclass

MAX_QUERY_LENGTH = 80
MAX_TOKENS = 5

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
    ("मसला", "spices", "masala"),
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
    ("ह्यान्डब्याग", "handbag", "bag", "jhola"),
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
    ("ढाका टोपी", "topi", "dhaka topi", "cap"),
    ("हस्तकला", "handicraft", "hastakala"),
    ("पश्मिना", "pashmina", "shawl", "sal"),
    ("सिंगिङ बाउल", "singing bowl", "bowl"),
    ("खुकुरी", "khukuri", "khukri"),
    # Words shoppers use that are not product types.
    ("नेपाली", "nepali", "nepal", "local"),
    ("सस्तो", "sasto", "cheap"),
)

_INDEX: dict[str, frozenset[str]] = {}
for _group in SYNONYM_GROUPS:
    for _word in _group:
        _INDEX[_word] = _INDEX.get(_word, frozenset()) | frozenset(_group)


@dataclass(frozen=True)
class SearchQuery:
    """`tokens` are what the shopper typed; `expansions[i]` are all terms that satisfy token i.
    A product matches when every token is satisfied by at least one of its expansions."""

    text: str
    tokens: tuple[str, ...]
    expansions: tuple[tuple[str, ...], ...]

    @property
    def is_empty(self) -> bool:
        return not self.tokens


def normalize(text: str) -> str:
    """NFC (so composed and decomposed Devanagari compare equal), lower case, single spaces."""
    text = unicodedata.normalize("NFC", text).lower()
    text = re.sub(r"[^\w\sऀ-ॿ-]", " ", text)  # keep letters, digits, Devanagari, -
    return re.sub(r"\s+", " ", text).strip()[:MAX_QUERY_LENGTH]


def _synonyms(token: str) -> frozenset[str]:
    candidates = {token}
    if len(token) > 3 and token.endswith("s"):
        candidates.add(token[:-1])  # "shoes" -> "shoe", "phones" -> "phone"
    found: set[str] = set(candidates)
    for candidate in candidates:
        found |= _INDEX.get(candidate, frozenset())
    return frozenset(found)


def parse_query(text: str | None) -> SearchQuery:
    clean = normalize(text or "")
    if not clean:
        return SearchQuery(text="", tokens=(), expansions=())

    # Multi-word synonyms ("rice cooker", "dhaka topi") are matched before splitting.
    tokens: list[str] = []
    expansions: list[tuple[str, ...]] = []
    rest = clean
    for phrase in sorted((w for w in _INDEX if " " in w), key=len, reverse=True):
        if re.search(rf"(?<!\S){re.escape(phrase)}(?!\S)", rest):
            tokens.append(phrase)
            expansions.append(tuple(sorted(_synonyms(phrase))))
            rest = re.sub(rf"(?<!\S){re.escape(phrase)}(?!\S)", " ", rest)
    for token in rest.split():
        if token not in tokens:
            tokens.append(token)
            expansions.append(tuple(sorted(_synonyms(token))))
    return SearchQuery(
        text=clean,
        tokens=tuple(tokens[:MAX_TOKENS]),
        expansions=tuple(expansions[:MAX_TOKENS]),
    )
