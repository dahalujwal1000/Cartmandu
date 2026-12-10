# ADR 0024: Account settings and privacy

- Status: Accepted (Phase 5, roadmap M4, owner decision D1)
- Date: 2026-12-10

## Context

Users could not change their name, phone or password while signed in, choose which messages
reach their email or phone, see what is stored about them, or close their account. Nepal's
Privacy Act 2018 expects people to be able to correct and remove their personal data. Orders,
ledger rows, reviews and the audit log reference user ids with `RESTRICT`, and escrow, payouts and
admin decisions depend on them, so a user row cannot simply be deleted.

## Decision

1. **Profile.** `PATCH /auth/me` changes the full name and the contact phone (a 98XXXXXXXX
   number, or cleared). The email and the sign-in phone are not edited here: they identify the
   account for sign-in (a verified change flow is future work).
2. **Password.** `POST /auth/password/change` needs the current password and applies the weak
   password check (ADR 0021). The token version goes up, other sessions are revoked, and this
   browser gets new cookies on its own session. Accounts without a password (Google or phone
   code) get `409 no_password`.
3. **Notifications.** `users.notification_prefs.muted` lists message kinds the user does not want
   outside the app. A muted message is still stored and shown in the app list; it is only left out
   of the email or SMS stub. One switch per kind, because each user has one external channel
   (email if they have one, else SMS).
4. **Export.** `GET /auth/me/export` returns profile, saved addresses, orders (as buyer, and as
   seller without the buyer's address), the user's reviews whatever their status, and
   notifications, as a JSON download. Once an hour per user.
5. **Deletion = anonymisation.** `POST /auth/me/delete` needs the word `DELETE` and, if the account
   has one, the password. Refused for admins and riders (closed by an admin), for anyone with an
   order not yet completed, cancelled or refunded, and for sellers with money still in escrow. It
   then: deletes saved addresses and notifications; reduces the delivery address on the user's
   checkouts to the recipient "Deleted user" and the area (province, district, municipality);
   revokes every session; sets the name to "Deleted user" and clears email, phones, password hash,
   Google link and preferences; marks the account inactive and deleted. A seller's listings are
   hidden. Orders, ledger rows, reviews (shown as "Deleted user") and audit entries stay.

## Consequences

- An email or phone number becomes free to register again after deletion.
- Admin audit entries keep the acting admin's id; admins cannot delete themselves, so this does
  not orphan them.
- Logs written before the deletion (masked contacts, ADR 0016) are not rewritten.

## Tests

`apps/api/tests/integration/test_account.py`; web `src/tests/account.test.tsx`.
