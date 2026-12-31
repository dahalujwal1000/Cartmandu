# ADR 0055: Real emails, only for the link to a new password

Status: accepted (2027-01-01, decided by the owner). Changes ADR 0031, which ruled out an email service. AGENTS.md says to ask the owner before using a real messaging provider; the owner chose this one, for this use only.

## Context

A review of version 2.8.0 found that nobody can get a new password on the live shop. The reset is built (ADR 0013), but the shop on Railway sends its emails nowhere, so it doesn't offer the link. Railway also blocks SMTP on its smaller plans; only services with an HTTPS address work.

## Decision

**`EMAIL_SENDER=resend` sends the reset link through [Resend](https://resend.com), over HTTPS.** The account and the sender's domain are the owner's.

- **Only the reset link.** Order news stays in the shop and the app. The free plan has 100 emails a day, and no buyer is written to without having asked.
- **Sample accounts are never written to.** Addresses at `example.com` and other reserved names (RFC 2606, RFC 6761) are dropped before Resend; bounces would harm the sender's domain.
- **The email goes out after the answer.** Otherwise the wait for Resend would show that an account exists. The answer is the same when Resend is down.
- **No key, no address and no link in the log.** From an error only its status and name are logged, because its text can quote the address.
- **A setup that can't work stops the start** (key or sender missing), like the Firebase key (ADR 0051). Railway then keeps the old version online.
- The email is in English and Nepali, because an account has no language. Plain text, without pictures or tracking.
- `GET /site/policies` says with `real_emails` whether to look in the spam folder or in the demo's inbox.

Without the setting nothing changes: Mailpit on a development computer, no emails elsewhere.

## Alternatives considered

- **SMTP to a mail provider.** Blocked at Railway below its Pro plan.
- **Brevo.** Whether it takes a sender without an own domain on the free plan could not be confirmed. The owner has a domain in Resend already.
- **Resend's Python package.** One request doesn't need a dependency.
- **A code by SMS.** Costs money, and there is no free provider for Nepal.

## Consequences

- Resend sees the address and the link of everybody who asks. The link works once, for 30 minutes.
- A failed send is not tried again; the buyer asks again (three links an hour for each account).
- An account that was found still takes a few milliseconds longer to answer, because its link is saved. The limit of 5 requests in ten minutes per address makes that hard to use.
- An account with a mobile number alone has no email and gets no link.
- Tested with a stand-in for Resend. A real email needs the owner's key.
