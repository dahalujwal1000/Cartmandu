# Usability walkthrough (Phase 5)

The project owner runs this with 3 to 5 people who have not used Cartmandu, on a phone and on a
laptop, against the demo stack (`make up`, `make seed`; demo password in the README). Watch, do
not help; note where people hesitate, ask, or go wrong. Fix what blocks a task; list the rest.

**Status: open. No session has been held yet.**

## Before a session

- **People:** 3 to 5 adults who have not used Cartmandu. Give each a code (P1, P2…). Write no names, numbers or emails.
- **Shop:** the local demo stack, never the live shop. For the app: the test build over the cable ([phone test](phone-test.md));
  it opens port 5184, so run `adb reverse tcp:5184 tcp:5173` and try it before the session.
- **Accounts** (password `cartmandu-demo`): `buyer@example.com`, `s001.seller@example.com`, `rider1@example.com`,
  `admin@example.com`. Nobody uses an account, address or phone number of their own; give them a made-up address.
- **Which tasks:** about 30 minutes per person. Give everybody B1, B2, B6 and B8, and three more. With a phone: M1 to M3.
- **Prepare, before each participant:** run `make sessions` about 15 minutes earlier, because one person uses up the orders of
  the last. It works only with a shop on this computer, and adds what the tasks need for `buyer@example.com`: a page and more of
  delivered orders, a return, a dispute, waiting orders, two deliveries, the coupon `TEST10`, a waiting seller and test photos. The
  first run takes about three minutes. It ends with a card for you: say the names and numbers on it where a task has [brackets].
  **These orders stay in the shop's records and sales figures**, so use a local shop whose data may change.
- **Codes:** for R1, run `make otp` after "I have arrived" is pressed, and say the code only when asked. For R2, wait until
  the time on the card; a code stops working after ten minutes.
- **Signing in:** the page opens on "Mobile number"; the accounts above need "Email".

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
| B2 | Buyer (guest) | Buy it with cash on delivery to a Kathmandu address with a landmark | Order number shown, and the person can say when to give the code (it is on the "Thank you" page) |
| B3 | Buyer | Sign in and tell me what you bought last and what it cost | Orders list read correctly |
| B4 | Buyer | The [product] you ordered arrived broken. You want to send it back | "Return requested" shown |
| B5 | Buyer | You like the [product] you bought. Tell other buyers, and show them [photo] | Review shown with photo |
| B6 | Buyer (guest) | Switch the site to Nepali and find the cart | Cart open in Nepali |
| S1 | Seller (s001) | Add a new product with two photos | On sale, photos shown |
| S2 | Seller | Send the order that has to leave first | "handed to a rider" shown, for the top order |
| S3 | Seller | The [product] from order [number] is back with you. Finish it | "Refunded" shown |
| A1 | Admin | [Shop] wants to sell here. Decide it | Seller shown as verified |
| A2 | Admin | A buyer and a shop disagree about order [number]. Decide it, then show me where your decision is recorded | Entry in the audit log found |
| R1 | Rider | Bring order [number] to the buyer. You are at the door now | Order completed |
| B7 | Buyer | You have the code [coupon]. Use it, and tell me what delivery costs and why | Says why the delivery charge changed, and sees the new total |
| B8 | Buyer | Find the order with the [product] you bought long ago | Correct order opens without paging through unrelated orders |
| R2 | Rider | You are at the door with order [number], but the buyer's code no longer works. What do you do, and how much cash do you still collect? | New code sent, amount said correctly |
| M1 | Buyer (Android app) | Find a present for a friend under Rs 1,000 | Product page open |
| M2 | Buyer (Android app) | Order it with cash on delivery | Order number shown |
| M3 | Buyer (Android app) | Find out when the order arrives and how to cancel it | Says the date and points at the button |

## Results

Only what really happened in a session goes here. Outcome: alone, with help, or not done.

| Date | Participant (code, device) | Task | Outcome | Minutes | Easy (1-5) | What happened | Fix |
|---|---|---|---|---|---|---|---|
| | | | | | | | |

## Summary

To fill in after the sessions: tasks completed without help, the main problems, what was changed.
