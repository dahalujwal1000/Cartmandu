# ADR 0047: A complaint gets a number and a last day for the answer

Status: accepted (2026-12-24). The owner chose it from a comparison with real shops.

## Context

A buyer can report a problem with a delivered order (ADR 0022, 0042), report a chat message, or ask about a product. There was no way to say anything else: a rider who asked for more money, a shop that does not answer, a refund that did not come, a question about one's own data. The contact page said only that there is no support team. A guest who lost the device they ordered with (ADR 0046) could not ask anybody.

## Decision

**Anybody can complain, with or without an account.** A topic, an order number if there is one, and what happened. A guest also gives a mobile number or an email address.

**A number and a day.** The complaint gets a number (C-001001) and the last day for the answer: 15 days, `COMPLAINT_ANSWER_DAYS`. The day is stored with the complaint, so changing the setting does not move a promise already made. The pages read the number of days from the API (`/site/policies`).

**One answer, in the open.** An admin answers once. The answer cannot be changed or taken back, and the audit log names who gave it. A buyer gets a notification. A guest is not written to, because this project sends no real messages: the page says so, and they read the answer with the number and their contact.

**The oldest day first.** The admin queue is sorted by the last day and marks those that are late. The menu and the overview count what waits.

**Guessing is slow.** A wrong number and a wrong contact get the same answer, and five wrong tries in 15 minutes close the number and the contact for the rest of that time, as in ADR 0046. One address can send five complaints an hour.

**Problems with a parcel stay where they are.** The form points to the order page for those. There the money is still held, photos can be sent and the shop is asked. A complaint moves no money.

## Alternatives considered

- **A conversation instead of one answer.** It is what chat with the shop is for, and it has no end. Somebody who is not satisfied can complain again.
- **Trust the order number a person types.** It is only a hint for the admin: order numbers can be guessed. The panel tells the admin not to write private things to somebody without an account.
- **Close a late complaint by itself.** That would reward not answering.

## Consequences

- Somebody has to answer. Before the site is opened to real people, the 15 days need a person behind them.
- One new table, `complaints` (migration `d2f4b6c8e0a3`). It is part of the data export and is deleted with the account.
- New: `POST /complaints`, `GET /complaints`, `POST /complaints/lookup`, `GET /admin/complaints`, `POST /admin/complaints/{id}/answer`.
- Sellers and riders have no form. Sellers reach the admins through a return or a dispute.

## Tests

`tests/integration/test_complaints.py`; web `src/tests/complaints.test.tsx`.
