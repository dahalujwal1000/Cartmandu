# ADR 0036: Chat between buyers and sellers

Status: accepted (2026-12-15; Nepal roadmap N14, decision D5)

## Context

Nepali shoppers ask before they buy, usually on Facebook or Viber. A seller who moves the buyer to a phone call can also move the payment outside Cartmandu, where escrow no longer protects it. Decision D5 chose text-only chat with polling (no websockets), masking and reports.

## Decision

**Threads.** A new `chat` module owns `chat_threads` and `chat_messages`. A signed-in buyer opens a thread with a seller about a product (product page), an order of their own (order page) or the shop (shop page). One thread exists per buyer, seller and subject (a unique constraint with `NULLS NOT DISTINCT`), so pressing the button again reopens it. Sellers reply but cannot start threads. Only the two parties can read or write a thread; anyone else gets 404, so a stranger cannot tell whether it exists.

**Masking.** Each message is masked on the server before it is stored, so neither side ever receives:
- phone numbers: seven or more digits, with spaces, dashes, dots, brackets or a leading `+` between them; Devanagari digits too. Dates written as `YYYY-MM-DD` are left alone;
- email addresses;
- links: anything starting `http(s)://` or `www.`, and bare domains with common endings (`.com`, `.np`, `.com.np` and others).

The message records that something was hidden, and the app says so under it. Prices, sizes and weights are not touched. The original text is not kept.

**Polling.** An open thread is fetched every 15 seconds (`poll_seconds` in the response), and the header's unread count every minute. Reading a thread, or replying in it, marks it read.

**Limits.** 20 messages a minute per user, 30 new threads an hour, 240 reads a minute (enough for polling) and 20 reports an hour. A message is text only, up to 1,000 characters.

**Reports.** Either side can report the other's message with a reason. Reporting it again changes nothing. Admins see open reports with up to five earlier messages for context, at `/admin/chat-reports`, and keep or remove each one (audited: `chat_message_kept`, `chat_message_removed`). A removed message stays in the database for the audit but shows as "Removed by Cartmandu".

**Accounts.** A user's data download includes the messages they wrote. Deleting a buyer account deletes that buyer's threads.

## Consequences

- Two tables (migration `b4d6f8a0c2e3`), no new dependency.
- Polling costs a request every 15 seconds per open thread. That is acceptable for a demo. Live updates (websockets or server-sent events) are future work.
- Masking can be dodged, for example by spelling out digits. Reports and admin review are the backstop.
- There are no new-message notifications beyond the unread counts, so a busy thread does not flood the notification list.
