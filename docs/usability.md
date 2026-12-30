# Usability walkthrough (Phase 5)

The project owner runs this with 3 to 5 people who have not used Cartmandu, on a phone and on a
laptop, against the demo stack (`make up`, `make seed`; demo password in the README). Watch, do
not help; note where people hesitate, ask, or go wrong. Fix what blocks a task; list the rest.

**Status: open. No session has been held yet.**

## Before a session

- **People:** 3 to 5 adults who have not used Cartmandu. Give each a code (P1, P2…). Write no names, numbers or emails.
- **Shop:** the local demo stack, never the live shop. For the app: the test build over the cable ([phone test](phone-test.md)).
- **Accounts** (password `cartmandu-demo`): `buyer@example.com`, `s001.seller@example.com`, `rider1@example.com`,
  `admin@example.com`. Nobody uses an account, address or phone number of their own; give them a made-up address.
- **Which tasks:** about 30 minutes per person. Give everybody B1, B2, B6 and B8, and three more. With a phone: M1 to M3.
- **Prepare:** B3 and B8 need earlier orders. B4 and B5 need a delivered order, S2 a waiting order, S3 a return, A2 a dispute,
  R1 a delivery and R2 an expired code. Make them beforehand.

### Read this aloud first (consent)

> This is a test of a student project, a shop called Cartmandu. We test the shop, not you. I will ask you to do some tasks and I
> will write down what happens, without your name. Nothing you order is real and no money moves. Please say aloud what you
> think. You can skip a task or stop at any time, without a reason. Is that all right for you?

Start only after a clear yes. Record no sound, video or face.

### For the person who watches

1. Read the task aloud, word for word. Don't say where to press.
2. Start the clock. Stay silent. If they ask, say: "What would you do if I were not here?"
3. After three minutes without progress, help, and write down "with help".
4. Write what they did and said, not what you think about it.
5. After each task ask: "How easy was that, from 1 (hard) to 5 (easy)?"
6. At the end ask: "What was the most confusing thing?" and "Would you trust this shop with your money? Why?"

### Result sheet, one per person

```
Code: P_    Date:            Device: phone / laptop    Language: English / Nepali
Consent given: yes

Task | Done alone / with help / not done | Minutes | Easy 1-5 | What happened, words they used
-----|-----------------------------------|---------|----------|-------------------------------
     |                                   |         |          |

Most confusing:
Would trust it with money? Why:
```

## Tasks

| # | Role | Task | Done when |
|---|---|---|---|
| B1 | Buyer (guest) | Find a pair of shoes under Rs 3,000 that can be paid in cash, using "juta" | Product page open |
| B2 | Buyer (guest) | Buy it with cash on delivery to a Kathmandu address with a landmark | Order page shows delivery status and explains when to share the code |
| B3 | Buyer | Sign in and see what was spent and on what | Orders list read correctly |
| B4 | Buyer | Return a delivered order that arrived damaged | "Return requested" shown |
| B5 | Buyer | Write a review with a photo | Review shown with photo |
| B6 | Buyer | Switch the site to Nepali and find the cart | Cart open in Nepali |
| S1 | Seller (s001) | Add a new product with two photos | On sale, photos shown |
| S2 | Seller | Ship the oldest order waiting | Rider assigned |
| S3 | Seller | Decide a return: the item is back | Refund confirmed |
| A1 | Admin | Verify a waiting seller | Seller shown as verified |
| A2 | Admin | Settle a dispute and find it in the audit log | Audit entry found |
| R1 | Rider | Deliver an order with the buyer's code | Order completed |
| B7 | Buyer | Apply a coupon and compare estimated and final delivery charges | Explains the difference and waits for repricing |
| B8 | Buyer | Find an older order by product name | Correct order opens without paging through unrelated orders |
| R2 | Rider | Recover an expired delivery code | Sends a replacement and identifies the remaining cash due |
| M1 | Buyer (Android app) | Find a gift under Rs 1,000 through Categories | Product page open |
| M2 | Buyer (Android app) | Order it with cash on delivery | Order number shown |
| M3 | Buyer (Android app) | Find out when the order arrives and how to cancel it | Says the date and points at the button |

## Results

Only what really happened in a session goes here. Outcome: alone, with help, or not done.

| Date | Participant (code, device) | Task | Outcome | Minutes | Easy (1-5) | What happened | Fix |
|---|---|---|---|---|---|---|---|
| | | | | | | | |

## Summary

To fill in after the sessions: tasks completed without help, the main problems, what was changed.
