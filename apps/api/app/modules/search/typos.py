"""Which word of the shop a misspelled word was meant to be: "shoes" for "shose". Pure.

Most mistakes are in the vowels or in doubled letters, or two letters are swapped, or one is left
out. Another consonant makes another word ("milk", "mink"), unless the two sound alike. The prices
were tried on 130 mistakes and 270 words that the shop does not have (ADR 0004).
"""

from collections import Counter
from collections.abc import Mapping

from app.modules.search.spelling import fold

SHORTEST = 4  # three letters have too many neighbours: "bag", "bug", "big"
SHORT = 4  # and here every letter that was typed has to be right: "mask" is not "musk"
LONG = 8
# What a slip costs: hardly heard, a whole letter, and what makes another word.
SLIGHT, WHOLE, ANOTHER_WORD = 1, 2, 9
MOST, MOST_IN_LONG = 2, 3

_VOWELS = frozenset("aeiouyअआइईउऊऋएऐओऔािीुूृेैोौ्")
_ALIKE = {
    frozenset(two)
    for two in (
        *("bp", "bv", "bw", "vw", "dt", "gk", "ck", "cs", "sz", "jz", "gj", "kq"),
        *("कख", "गघ", "चछ", "जझ", "टठ", "डढ", "तथ", "दध", "पफ", "बभ", "टत", "डद", "पब"),
    )
}
_SAME_SOUND = (("ph", "f"), ("ck", "k"), ("oo", "u"), ("ee", "i"), ("aa", "a"))


def closest(typed: str, words: Mapping[str, int], *, unfinished: bool = False) -> str | None:
    """Of `words` (with the number of products that have them), or None when no word is close.
    An `unfinished` word is compared with how the words begin."""
    if not can_be_misspelled(typed):
        return None
    ways = _ways_to_write(typed)
    most = MOST_IN_LONG if len(typed) >= LONG else MOST
    most_strange = 0 if len(typed) <= SHORT else 1
    found = []
    for word, products in words.items():
        if not can_be_misspelled(word):
            continue
        slips, strange = min(
            _compare(mine, theirs, unfinished)
            for mine, theirs in zip(ways, _ways_to_write(word), strict=True)
        )
        if slips <= most and strange <= most_strange:
            found.append((slips, strange, -products, word))
    return min(found)[-1] if found else None


def can_be_misspelled(word: str) -> bool:
    """A number is another model, not a mistake."""
    return len(word) >= SHORTEST and not any(ch.isdigit() or ch == "-" for ch in word)


def _ways_to_write(word: str) -> tuple[str, str]:
    """As it is, and by its sound."""
    word = by_ear = fold(word)
    for letters, sound in _SAME_SOUND:
        by_ear = by_ear.replace(letters, sound)
    return word, by_ear


def _compare(typed: str, word: str, unfinished: bool) -> tuple[int, int]:
    """The slips between the two, and how many of the typed letters the word does not have."""
    if typed[0] != word[0]:
        return ANOTHER_WORD, 0
    strange = (Counter(typed) - Counter(word)).total()
    return (_slips(typed, word, unfinished) if strange <= 1 else ANOTHER_WORD), strange


def _letter(word: str, at: int) -> int:
    """To leave this letter out, or to write it where it does not belong."""
    doubled = at > 0 and word[at - 1] == word[at]
    return SLIGHT if doubled or word[at] in _VOWELS else WHOLE


def _instead(typed: str, meant: str) -> int:
    if typed == meant:
        return 0
    alike = {typed, meant} <= _VOWELS or frozenset((typed, meant)) in _ALIKE
    return SLIGHT if alike else ANOTHER_WORD


def _slips(typed: str, word: str, unfinished: bool) -> int:
    """The cheapest way from one to the other (Damerau-Levenshtein, with prices)."""
    before: list[int] = []
    last = [0]
    for j in range(len(word)):
        last.append(last[j] + _letter(word, j))
    for i, mine in enumerate(typed):
        now = [last[0] + _letter(typed, i)]
        for j, theirs in enumerate(word):
            costs = [
                last[j + 1] + _letter(typed, i),
                now[j] + _letter(word, j),
                last[j] + _instead(mine, theirs),
            ]
            if i and j and mine == word[j - 1] and typed[i - 1] == theirs:
                costs.append(before[j - 1] + WHOLE)  # swapped
            now.append(min(costs))
        before, last = last, now
    return min(last) if unfinished else last[-1]
