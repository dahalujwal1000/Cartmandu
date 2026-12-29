"""Which words the products of the shop have. Database access only."""

from collections.abc import Sequence

from sqlalchemy import Boolean, func, literal, or_, select, union_all
from sqlalchemy.orm import Session

from app.modules.catalog.models import Product
from app.modules.catalog.search_match import has_word

# Between two words: neither a letter nor a digit, nor one of the two invisible joiners.
_GAP = "[^[:alnum:]\u0900-\u097f\u200c\u200d]+"
# A word that only one or two products have in their name could itself be a mistake.
COMMON = 3
_LIVE = Product.deleted_at.is_(None)


def found_as_written(
    session: Session, words: Sequence[Sequence[str]], *, starts: bool
) -> list[bool]:
    """For each word, with its other forms, whether a product has it letter for letter. With
    `starts` the beginning of a word is enough."""
    has = [func.bool_or(or_(*[has_word(form, starts=starts) for form in forms])) for forms in words]
    return [bool(yes) for yes in session.execute(select(*has).where(_LIVE)).one()]


def words_in_use(session: Session) -> dict[str, int]:
    """The words that say what the products are or who makes them, and those that several have in
    their name, each with its number of products."""
    name = Product.name_en + " " + func.coalesce(Product.name_ne, "")
    kind = func.coalesce(Product.name_romanized, Product.name_ne, "")
    maker = func.coalesce(Product.brand, "")
    words = union_all(
        *(
            select(
                Product.id,
                func.regexp_split_to_table(func.lower(text), _GAP).label("word"),
                literal(tells, Boolean).label("tells"),
            ).where(_LIVE)
            for text, tells in ((name, False), (kind + " " + maker, True))
        )
    ).subquery()
    products = func.count(words.c.id.distinct())
    rows = session.execute(
        select(words.c.word, products)
        .where(words.c.word != "")
        .group_by(words.c.word)
        .having(or_(func.bool_or(words.c.tells), products >= COMMON))
    )
    return {word: count for word, count in rows}
