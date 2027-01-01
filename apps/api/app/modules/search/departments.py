"""Words that name a part of the shop: "kids" is all of Kids' Fashion, whatever its products are
called (ADR 0004). Pure: which categories are meant is said by their slugs."""

import re
from dataclasses import dataclass

from app.modules.search.spelling import fold


@dataclass(frozen=True)
class Department:
    """`home` comes first in the results, and `beside` after it. The `words` are looked for in the
    names of all other products, as words of their own. A product whose name has one of the
    `others` instead is for somebody else: children's shoes are all in one category. A name for
    everybody (`shared`) comes after one with the words, and before one that names nobody."""

    words: tuple[str, ...]
    home: str
    beside: tuple[str, ...] = ()
    others: tuple[str, ...] = ()
    shared: tuple[str, ...] = ()


def _words(text: str) -> tuple[str, ...]:
    return tuple(text.split())


_KIDS_SHOES = "kids-fashion-footwear"
_KIDS = _words("बालबालिका बच्चा केटाकेटी kids kid children childrens child") + _words(
    "balbalika bachcha bachha baccha ketaketi"
)
_BOYS = _words("केटा boys boy keta")
_GIRLS = _words("केटी girls girl keti")
DEPARTMENTS = (
    Department(_KIDS, "kids-fashion", ("babies-toys",)),
    Department(_BOYS, "kids-fashion-boys-clothes", (_KIDS_SHOES,), others=_GIRLS, shared=_KIDS),
    Department(_GIRLS, "kids-fashion-girls-clothes", (_KIDS_SHOES,), others=_BOYS, shared=_KIDS),
    Department(
        _words("महिला women womens woman ladies lady mahila"),
        "womens-fashion",
    ),
    Department(
        _words("पुरुष men mens man gents gent purush"),
        "mens-fashion",
    ),
)
_BY_WORD = {fold(word): part for part in DEPARTMENTS for word in part.words}
_NEPALI_ENDING = re.compile(f"(?:{fold('हरू')})?(?:को|का|की|लाई)?$")


def department_of(word: str) -> Department | None:
    """Also for "बच्चाको" and "बच्चाहरूलाई"."""
    folded = fold(word)
    return _BY_WORD.get(folded) or _BY_WORD.get(_NEPALI_ENDING.sub("", folded, count=1))
