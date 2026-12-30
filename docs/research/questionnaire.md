# Requirements questionnaire (Phase 1)

Target: 15 to 20 online shoppers and sellers in Nepal. Distribute with Google Forms or similar.
Do not collect names, phone numbers or emails; responses are anonymous. Summarise results in
`docs/research/questionnaire-results.md` (counts and percentages only).

**Status: open. No answers have been collected yet.**

**Setting up the form** (Google Forms or similar): switch off "Collect email addresses" and "Limit to 1 response", because both ask people
to sign in. Paste the consent line as the description. A form can only jump at the end of a page, so use four pages.
Page 1: questions 1 to 3; in question 1 "Seller only" goes to page 3, the others to page 2. Page 2: questions 4 to 13, then the extra
question "Do you also sell online?"; "Yes" goes to page 3, "No" to page 4. Page 3: 14 to 20. Page 4: 21 and 22. Answers in brackets are single choice, but let people tick
several in 14. Make only question 1 and the extra question required. Look at the form once signed out before you share it.

**Consent line (top of form):** "This survey is for a university final year project. It is
anonymous and takes about 5 minutes. You can stop at any time."

## Section A: About you

1. Which describes you? (Buyer only / Seller only / Both)
2. Where do you usually receive deliveries? (Kathmandu Valley / Other city / Outside a city)
3. How often do you buy online? (Weekly / Monthly / A few times a year / Rarely)

## Section B: Buyers

4. Which payment do you use most? (Cash on delivery / eSewa / Khalti / Card / Bank transfer / Other)
5. Why do you choose that method? (free text)
6. Have you received a wrong, fake or damaged item? (Yes, more than once / Once / Never)
7. If yes, was it resolved? (Refund / Replacement / No resolution / Did not try)
8. Would you prepay if the platform held the money until you confirmed delivery with a code? (Yes / Maybe / No)
9. How do you usually describe your address to a rider? (Landmark / Tole name / Map pin / Phone call / Other)
10. Do you search in Romanized Nepali (e.g. "juta"), Nepali script, English, or a mix?
11. How much do reviews influence your purchase? (1 to 5)
12. Have you seen reviews you believed were fake? (Often / Sometimes / Never)
13. Would "Lowest price in 30 days" or price-history charts change your decision? (Yes / No / Not sure)

## Section C: Sellers

14. Which platforms do you sell on? (own website / Daraz / Facebook or Instagram / other)
15. What share of your orders are cash on delivery? (under 25% / 25 to 50% / 50 to 75% / over 75%)
16. Roughly what share of COD orders are refused or not collected? (under 5% / 5 to 15% / 15 to 30% / over 30% / don't know)
17. How long do you wait to receive payment after delivery? (same day / under a week / 1 to 4 weeks / longer)
18. Would a risk warning on suspicious COD orders help you? (Yes / Maybe / No)
19. How do you decide how much stock to reorder? (free text)
20. Would you upload products by CSV if available? (Yes / No / Not sure)

## Section D: Open

21. What is the biggest problem with buying or selling online in Nepal today? (free text)
22. One feature that would make you trust a new platform? (free text)

## Mapping to requirements

| Question | Informs |
| --- | --- |
| 4, 5, 8, 15, 17 | Escrow and payment design (ADR 0002) |
| 9 | Landmark address form and quality check |
| 10 | Devanagari and Romanized search |
| 11, 12 | Fake-review detector priority |
| 13 | Price history and 30-day badge |
| 16, 18 | COD risk scorer framing (survey answers are context, not training labels) |
| 19, 20 | Demand forecast and CSV upload |
