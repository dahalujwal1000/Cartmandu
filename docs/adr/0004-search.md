# ADR 0004: Product search and autosuggest

- Status: Accepted (Phase 2)
- Date: 2026-12-06

## Context

Demo 1 requires that "juta" (Romanized Nepali) and "जुत्ता" (Devanagari) both find shoes
(AGENTS.md 7, 8.5). Shoppers also type English, mixed scripts and misspellings. The catalogue is
a few hundred products; the stack is PostgreSQL 16 and FastAPI, and new services need an ADR.

## Decision

1. **Synonym expansion in code.** `app/modules/search/service.py` holds a small table of word
   groups (Devanagari, English, Romanized spellings), mirroring the product-type vocabulary in
   `scripts/generate_catalog.py`. A query is normalised (NFC, lower case), multi-word phrases
   such as "dhaka topi" are matched first, and each remaining word expands to its group.
   A fixed word list in `tests/unit/test_search_terms.py` guards the table.
2. **PostgreSQL `pg_trgm` for matching.** Each word must match (substring `ILIKE`, or
   `word_similarity >= 0.65` for words of 4+ letters, which tolerates typos like "jutaa"; 0.75 for
   words in Nepali letters, where other words look more alike) in the
   product's English name, Nepali name, search words or brand. A word of up to three letters has to
   be a word of its own, with an ending such as "s" or "को" at most: "dal" is not found in "sandal",
   "men" not in "women" and "5" not in "15" (amended 2026-12-23). While typing, and when nothing
   else is found, it may be the start of a word. GIN trigram indexes back the
   `ILIKE` scans. Trigrams work on Devanagari as well as Latin text.
3. **Ranking.** Sum over words of the best word similarity, plus a bonus when the word names the
   product's type (its search words, or the Nepali name of a seller's own product), so phones
   outrank phone holders for "mobile". The brand is not among the search words: "honey" finds honey
   before the toys of Jam & Honey. The bonus grows with how much of the kind the word fills
   (`similarity`), because the kind of a phone cover also has the word "mobile" in it, and a word in
   the product's own name counts a little more, because the data set has shared kinds such as
   "belt / cap" (amended 2026-12-23). Measured on 24 common searches of the demo catalogue, with a
   rule for each that says which names are right: 80% of the first products were what was asked
   for, 59% before. Weights between 0.5 and 3 for the first and 0.02 and 0.2 for the second gave the
   same result.
4. **Fallback.** If no product matches every word, the API returns products matching any word
   and says so (`match: "any"`), so one unknown word does not empty the page. A number alone does
   not count there: "iphone 5" shows iPhones, not everything with a 5. If that finds nothing either, words of 5+
   letters may match at 0.5 ("snekers" finds sneakers; `match: "similar"`). The page says that
   nothing matched and that these are similar, the search still counts in the admin's report of
   searches without results, and the typeahead leaves them out.
5. **Autosuggest** (`GET /search/suggest`) reuses the same matching for up to 6 products and 3
   categories, rate limited to 120 requests per minute per IP. The web client debounces typing
   (200 ms) and asks only from 2 characters.

6. **One spelling for Nepali words that sound alike** (added 2026-12-23). "टोपि" is "टोपी", "शर्ट" is
   "सर्ट" and "सामसुंग" is "सामसुङ". `search/spelling.py` folds long and short vowels, श, ष and स,
   ब and व, the ways to write a nasal, doubled letters and invisible joiners. The typed word is
   folded in Python; the product's texts are folded by PostgreSQL in two generated columns,
   `products.spelled_name` (both names and the brand) and `spelled_kind` (the search words, or the
   Nepali name of a seller's own product). A new rule needs a migration that writes them again; a
   test compares both sides. Folding during each search took three times as long.
7. **Only the typed word can have a typo.** Synonyms are compared letter for letter, which more than
   halves the time of a search.
8. **A misspelled word is corrected, and the page says so** (added 2026-12-29). Trigrams compare
   groups of three letters, and in a short word one slip changes most of them: "moblie" found nothing,
   and the first result for "shose" was a garage stool.
   - *Which words:* those that neither the synonym tables nor any product has letter for letter. They
     are compared with the words the shop uses: the search words and brands of its products, and
     words that at least three products have in their name. A word of one or two names could itself
     be the mistake. The words are read from the products when they are needed, which takes 27 ms for
     695 products, so there is no list to keep up to date.
   - *Which word was meant* (`search/typos.py`, pure): the one with the cheapest slips. A vowel, a
     doubled letter or a consonant that sounds alike costs least; a missing or swapped letter costs
     double; any other consonant makes another word ("mask" is not "musk"). The first letter has to be
     right, and words with fewer than four letters or with a digit are never changed.
   - *Measured on lists written for this:* of 132 mistakes in English and Romanized Nepali, 114 are
     corrected rightly and 3 wrongly; of 423 real words, most of which the shop does not sell, 5 are
     changed ("vodka" to "vedaka", a rice). In Nepali letters, 29 of 40 mistakes, and 1 of 105 real
     words is changed.
   - *What the buyer sees:* `corrected` in the answer names the search that was made, and the website
     and the app say "Showing results for “shoes”" with a way to search for exactly what was typed
     (`as_typed`). Suggestions are for the corrected words too. The search still counts in the
     admin's report, because a wrong correction can only be noticed there.
   - The corrected words are tried first (all of them, some, look-alikes), then the typed ones in the
     same order.

9. **A word can name a part of the shop** (added 2026-12-31). "kids" found 8 products, because only 8 say
   so in their name, while Kids' Fashion had 40; "child" found dal ("Chilka") and "ladies" computer cases.
   `search/departments.py` lists the words for kids, boys, girls, women and men in English, Nepali and
   Romanized Nepali. Such a word means everything in that category, and also products elsewhere with one
   of these words as a word of its own in the name. The category comes first in the results. For
   "kids" toys and baby care follow, so that "kids toys" works. These words are not compared by likeness.
   On the 759 products: "kids" 79 (all 40 of Kids' Fashion first), "men" 62 (36 before), "women" 74 (54).
10. **A longer name can be another thing** (added 2026-12-31). A search for "rice" alone leaves out rice
   cookers, and one for "bag" bean bags (`OTHER_THINGS`). With a second word, while typing, or when the
   shop has nothing else, they are there. "झोला" and "ब्याग" now have the same synonyms as "jhola", so that
   both scripts give the same products in the same order.
11. **Boys and girls** (added 2027-01-01). All children's shoes are in one category, so "boys shoes" also
   showed "Girls' Bow Mary Jane Shoes". A search for one now leaves out names that say the other, unless
   the name or the search has both. Names for that child come first, then "Kids'", then names that say
   nobody ("Baby Star Print Shoes"). On the 759 products: "boys shoes" 7, "girls shoes" 8.
12. **Little words are not searched for** (added 2027-01-01): "ko", "for", "and", "र" and a few more
   (`LITTLE_WORDS`). "keta ko jutta" and "shoes for boys" found no product with every word, and so showed
   everybody's shoes. A search of nothing else still looks for them.

## Alternatives considered

- **Elasticsearch / Meilisearch:** better relevance tuning, but another service to run, secure
  and explain, for a catalogue of 195 products. Rejected for scope (AGENTS.md rule 8).
- **PostgreSQL full-text search (`tsvector`):** no Nepali dictionary or stemmer ships with
  PostgreSQL, and it does not tolerate typos. Rejected.
- **A spelling dictionary (hunspell):** it knows English, but not "kurtha", "Goldstar" or what this
  shop sells, and it is one more package. Rejected (2026-12-29).
- **Machine transliteration library:** general Romanized-to-Devanagari conversion is ambiguous
  (juta / jutta / jutaa) and adds a dependency; a curated table is predictable and testable.

## Consequences

- New products of a new type need a synonym group added, or they are found only by their
  English name. The table is small and reviewed with the catalogue.
- Thresholds (0.65, last resort 0.5, bonus 0.5) were chosen on the demo catalogue and are covered by tests; they
  may need retuning if the catalogue grows a lot.
- The search module is pure (no database); the catalogue service applies it, which avoids an
  import cycle between the two modules.
