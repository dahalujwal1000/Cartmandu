# Cartmandu on Railway

This profile targets a short demonstration with three services in one project. Confirm
the account's current allowance, sleep behaviour and usage cap before publishing.
Local tests cannot establish the eventual monthly cost. Keep the Compose stack for
full demonstrations with background processing.

## Prepare locally

Use Node 22, the installed web dependencies, the downloaded ABO photos and the four
trusted models built by this project. The Android app goes online with the shop, so run
`make android` first ([how to release it](android.md#release-a-new-version)). Run from the
repository root.

```sh
bash infra/railway/package.sh
```

The script builds the current working tree and prints a new temporary folder. Only
its two service directories are deployment roots. Photos that no product uses are left out. Their contents include ignored
photos and models that a Git checkout alone cannot reproduce. Regenerate after
edits or a reboot. It stops if a photo named in the catalogue is missing: run
`make abo-catalogue` and `make commons-photos` first. It also stops if the signed app is missing or isn't the version
that the server names as the newest. The photos add about 130 MB to the web package, so check
Railway's upload limit before deploying. Keep the packages outside Git. Never include real user data,
private uploads or environment files. Review the public Vite settings before building.

Set `PACKAGE` to the printed folder and verify locally with Podman.

```sh
podman build -t localhost/cartmandu-railway-web:preview "$PACKAGE/web"
podman build -t localhost/cartmandu-railway-ml:preview "$PACKAGE/ml"
podman pull docker.io/library/postgres:16-alpine
bash infra/railway/smoke.sh
```

The test creates an isolated temporary pod, migrates a fresh database, seeds synthetic
accounts with a random password and checks readiness, catalogue, SPA routing, security
headers, missing assets, the download of the Android app and all four models. It removes its own pod on exit.

## When publication is approved

1. Create PostgreSQL with persistent storage. Verify that the migration role can
   enable pg_trgm. Keep the database private.
2. Use the staged ml directory as a private Dockerfile service. Set PORT to 8001.
   The health path is /health. Use a private network with IPv4 support.
3. Use the staged web directory as a single Dockerfile service with one replica.
   Configure the variables below before starting the deployment. Only web needs
   a public HTTPS domain. The pre-deploy command migrates the database and brings
   the photos, texts and sizes of catalogue products up to date, without touching prices, stock or
   accounts. It also adds catalogue products that the shop doesn't have yet, for sellers who are
   there (ADR 0054); its log says how many. Never run `python start.py seed` on a shop in use: it
   resets prices and stock. /api/v1/health/ready checks connectivity. The frontend uses same-origin /api.

| Web variable | Value |
| --- | --- |
| DATABASE_URL | Reference the private PostgreSQL connection URL |
| JWT_SECRET | Generate a fresh private random secret with at least 32 bytes of entropy |
| PUBLIC_ORIGIN | Exact HTTPS site origin without a trailing slash, or use the automatic RAILWAY_PUBLIC_DOMAIN |
| ML_SERVICE_URL | http://ml.railway.internal:8001 if the private service is named ml |
| RUN_JOBS | false for idle sleep |
| JOBS_ON_VISIT | Leave unset (true): a visit runs the jobs that are due. false turns every job off |
| SEED_DEMO_PASSWORD | Private random value of at least 20 characters for initial demo seeding only |
| GOOGLE_SITE_VERIFICATION | Optional: the `content` value of Google Search Console's HTML-tag verification; added to every page's head |
| GOOGLE_ANDROID | true once Google Cloud Console has the app's entry ([steps](android.md#continue-with-google)); shows Google sign-in in the Android app |
| FIREBASE_SERVICE_ACCOUNT | **Secret.** The whole key file of the Firebase service account ([steps](android.md#order-messages)); empty sends no messages to phones |
| EMAIL_SENDER | `resend` sends the link for a new password to real mailboxes ([steps](#emails-for-a-new-password)). Unset: no emails, and the pages don't offer the link |
| RESEND_API_KEY | **Secret.** The API key from Resend, starts with `re_` |
| EMAIL_FROM | The sender, on the domain verified in Resend: `Cartmandu <no-reply@your-domain>` |
| SEO_INDEX_CATALOGUE | Leave unset (false): search engines see only `/` and `/about`. Set true only when the catalogue is real |

On a fresh demo database run `python start.py seed` once in the web service, then
remove the seed variable. All seeded roles share this password. Keep it private
and use a separate buyer account for visitors. Avoid public testing with real
personal information. Leave payment providers off. Production rejects mocks.

## Emails for a new password

Without this, "Forgot password?" says that recovery is not available ([ADR 0055](adr/0055-real-emails-for-a-new-password.md)).

1. In [Resend](https://resend.com), under Domains, the domain must say **Verified**. If not, add the
   records it shows to the domain's DNS.
2. Under API Keys, make a key with **Sending access**, for this domain only.
3. Set the three variables in the `web` service together: `RESEND_API_KEY`, `EMAIL_FROM` and
   `EMAIL_SENDER=resend`. The version live since 2027-01-01 knows them; the ones before would not
   start with `EMAIL_SENDER=resend`. Saving them changes nothing yet: a new deployment does.
4. Ask for a link for an account of your own and open it.

If a variable is missing, the new version doesn't start, its log names the variable, and the old one
stays online. To turn emails off, remove `EMAIL_SENDER`. If the key was ever shown somewhere, delete
it in Resend and make a new one.

## Deploy a new version

Package, build and smoke-test as above, then upload the web package:

```sh
cd "$PACKAGE/web"
npx -y @railway/cli link -p Cartmandu -e production
npx -y @railway/cli up --service web --environment production --ci --no-gitignore
```

`--no-gitignore` is needed: the photo folders carry a `.gitignore` that keeps the photos out of
Git, and without the option the upload leaves them out too. Deploy `ml` the same way, but only when
`services/ml` or its models have changed.

## Back up the live database

Do this before every deploy with a migration. The database has no public address and needs none: the
Railway tool opens a tunnel to it. It asks for an SSH key in `~/.ssh` that is registered at Railway.

```sh
npx -y @railway/cli ssh keys add               # once; remove it afterwards with "ssh keys remove"
npx -y @railway/cli connect Postgres --tunnel-only -P 55432   # leave it open; it shows the password
```

In a second terminal, with the password from the first one in `PGPASSWORD`:

```sh
podman run --rm --network host -e PGPASSWORD docker.io/library/postgres:18-alpine \
  pg_dump -h 127.0.0.1 -p 55432 -U postgres -Fc railway > live.dump
```

The live database is PostgreSQL 18, and `pg_dump` must not be older. Development and tests use
version 16. Keep the file outside the project, because it holds real accounts, and restore it once
into a throwaway database: a backup that nobody has restored is only a hope.

**Going back after a migration.** The version before doesn't know the newest migration, and its
pre-deploy command stops. Build the package from the old commit plus the new migration files. Then it
starts, as long as the migration only added something.

## Settings saved at Railway

Railway runs the pre-deploy command saved in the web service's settings, not a new one from
`railway.toml`. On 2026-12-22 a deploy with a renamed command was refused for that reason, and the
old version stayed online. Keep the name `python start.py migrate`, or change it in both places.

Railway stops reading `railway.toml` on 2027-01-01
([its notice](https://docs.railway.com/infrastructure-as-code#migrating-from-config-as-code)).
The pre-deploy command, the health path and its 120-second limit are also saved in the service's
settings. The saved builder is Railpack, not Dockerfile, but Railway builds with a Dockerfile when it
finds one. The first deploy after that date did so, and ran the migration and the health check.
A change to these settings now has to be made at Railway, not in `railway.toml`.

## When Railway pauses deployments

On 2027-01-01 the page of the service said "Limited Access: Deploys on free and trial plans are paused
temporarily." The shop stayed online, but a new version or a changed variable has to wait. Don't plan
a deploy for the day of a presentation.

The trial ends 30 days after the account was made. The
[Free plan](https://docs.railway.com/pricing/free-trial) follows by itself, with $5 of use a month and
no card. When a month's $5 is used up, the services stop until the next one.

## Search engines

Only the home page and `/about` are indexable. Every other page is sent with
`X-Robots-Tag: noindex`, and the sitemap lists those two pages only, so the synthetic
products and prices stay out of real shopping searches. After deploying, add the site to
Google Search Console (URL-prefix property, HTML-tag method via `GOOGLE_SITE_VERIFICATION`)
and Bing Webmaster Tools, then submit `/sitemap.xml`.

## Limitations to verify before public use

- Uploaded photos and seller documents use local disk and disappear on redeployment.
  Arrange durable private storage before accepting important uploads. The catalogue
  images bundled at build time are unaffected.
- Review checks, forecasts, payment expiry, the last day to send an order (ADR 0041), media
  cleanup and wishlist notifications run only after a visit, so the service can still sleep. On
  a day without visitors they wait. `RUN_JOBS=true` runs them all the time and can consume the
  allowance.
- Email and SMS remain simulated. Buyers and guests open their delivery code on the order page
  while the rider is at the door: `start.py` sets `OTP_SENDER=order_page` (ADR 0039). Phone
  sign-in codes reach nobody, and password reset links only with `EMAIL_SENDER=resend` (above).
  Visitors need an email and a password, or Google. The website and the app don't offer what can't arrive: they ask
  `/site/policies` (`phone_sign_in`, `password_reset`). Keep development logs and credentials
  private.
- Test proxy client addresses, login cookies, cold starts, migrations, model inference,
  private DNS and memory under realistic usage before distributing the URL.
  A sleeping ML service may trigger the API's existing fallback behaviour.
- Monitor usage and database storage. Stop the demo before reaching the allowance.
  Back up PostgreSQL yourself (above). This profile omits the Compose backup container, and Railway
  offers its own backups only to Pro workspaces (tried on 2026-12-22).
