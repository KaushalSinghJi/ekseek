# EkSeEk: safe one-to-one tutoring for India

A complete Android app (Expo / React Native) and backend (Supabase, Mumbai region) for one-to-one classes between verified teachers and students, with parents in control for under-18s. Phone numbers are never shown to anyone.

The app runs in two modes:

- **Demo mode** (default): a built-in backend with sample students, parents and teachers. Everything works offline and the data stays on the phone. Use it to try the app and show it to people.
- **Live mode**: set two values in `.env` (or in GitHub) and the same app talks to your Supabase project.

## What's built

| Area | What it does |
|---|---|
| Sign-in | Phone OTP (live) or demo accounts. Display names only. Date of birth decides under-18 rules and is never shown |
| Family link | A student's 6-letter family code lets a parent link to their account |
| Teacher search | Filter by subject, search by class or language. Under-18s only see police-verified teachers |
| Teacher profile | Verification badges, rating (shown after 5 reviews), tag breakdown, reviews from verified classes only |
| Slots | Weekly availability in IST, 30 or 60-minute classes, 10-minute buffers, an hour's lead time, a daily cap, and 7 am–9 pm only for under-18s. Double booking is blocked by the database |
| Parent approval | Every under-18 booking waits for a parent, who approves within a monthly spending limit and pays |
| Payments | Razorpay checkout. Money is held until the class happens. Teacher gets 85%, platform 15%. Cancellation: full refund 12+ hours before, 50% later, full refund and a strike if the teacher cancels |
| Chat | In-app only. Phone numbers (including spelled-out or Hindi digit words and Indic numerals), emails, UPI IDs, links and other apps' handles are blocked **on the server**, and every attempt is logged for the safety team. Parents can read their child's chats |
| Masked calls | Exotel connects both phones through an EkSeEk number, only from 15 minutes before to 15 minutes after a booked class |
| Video classes | 100ms rooms hosted in India, opened from 15 minutes before a class. Recording is set on the 100ms template |
| Ratings | Both sides rate after the class. A rating stays hidden until both have rated or 48 hours pass, so nobody can rate in return |
| Safety | Report and block from every chat and class, report reasons, a staff access log, the 112 and Childline 1098 numbers shown in the app |
| Teachers | 5-step verification with private document upload, a weekly availability grid, an earnings dashboard |
| Privacy | Phone numbers, emails, dates of birth and moderation logs sit in a `private` schema the app can't read. Account deletion request in the app |

## Try it now

```bash
npm install
npm run web        # opens the app in a browser, in demo mode
npm test           # unit tests for the chat filter, slots, money and rating rules
```

Demo accounts: **Aarav** (Class 10, under 18), **Neha** (19), **Meera** (Aarav's parent), **Priya S.** (verified teacher), **Kavya T.** (new teacher still being verified). *Account › Reset demo data* starts over.

## Build the APK

### Option A: GitHub (no Android tools needed)
1. Push this folder to a GitHub repository.
2. Open **Actions › Build Android APK › Run workflow** (it also runs on every push to `main`).
3. When it finishes (about 15 minutes), download **EkSeEk-live-apk** from the run's Artifacts, unzip, and install `app-release.apk` on an Android phone. You'll need to allow installing from unknown sources.

### Option B: your own computer
Install Node 22, JDK 21 and Android Studio (for the Android SDK), then run `./scripts/build-apk.sh`.

This APK is signed with a debug key, which is fine for testing and sideloading. For the Play Store, create an upload keystore and use `eas build` or Gradle signing ([Expo docs](https://docs.expo.dev/build/introduction/)).

## Go live

### 1. Supabase (database, sign-in, storage)
1. Create a project at supabase.com and pick the region **South Asia (Mumbai)**, so data stays in India.
2. Install the [Supabase CLI](https://supabase.com/docs/guides/cli), then:
   ```bash
   supabase link --project-ref YOUR-PROJECT-REF
   supabase db push          # creates tables, rules and functions from supabase/migrations
   ```
3. **Authentication › Providers › Phone**: turn it on and connect an SMS provider. Sending OTPs to Indian numbers needs DLT registration with TRAI through your SMS provider. Until that's done, migration `…05_sms_hook.sql` plus the **Send SMS hook** (Authentication › Auth Hooks › `public.send_sms_hook`) let phone sign-in run with **test phone numbers** only (Authentication › Providers › Phone › *Test Phone Numbers and OTPs*, e.g. `919000000001=482915`). When the SMS provider is ready, delete the hook and connect the provider.
4. **Database › Extensions**: enable `pg_cron`, then run this once in the SQL editor:
   `select cron.schedule('complete-finished-classes', '*/10 * * * *', 'select private.complete_finished_classes()');`
5. Put the **Project URL** and **anon key** (Settings › API) into `.env` (from `.env.example`) for local builds, or into GitHub repo **Variables** named `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`. Never put the `service_role` key in the app.

On a test project you can skip Razorpay and confirm payments instantly:
`update private.settings set value = 'true' where key = 'demo_payments';` (never on the production project).

### Staff console (team only)
Sign up in the live app with your own phone number (any role), then make yourself staff once in the SQL editor:
`insert into private.staff (user_id, note) select id, 'Founder' from auth.users where phone = '91XXXXXXXXXX';`
Account › **Open team console** then shows:
- **Teacher checks**: open each uploaded document (every opening is logged), approve, or send back with a note the teacher sees.
- **Safety**: user reports (dismiss / warn / strike / pause) and blocked contact-sharing attempts (digits hidden). Reading a chat needs a reason, which is logged. Three strikes pause a teacher automatically.
- **Teacher payouts**: every Monday, *Prepare payouts* bundles last week's earnings (85%) per teacher. Pay each by UPI from the business bank account and enter the UTR to mark it paid. A class can never be paid twice.

### 2. Server functions (payments, video, calls)
```bash
supabase functions deploy payments --no-verify-jwt
supabase functions deploy class-room
supabase functions deploy masked-call
supabase secrets set RAZORPAY_KEY_ID=... RAZORPAY_KEY_SECRET=... RAZORPAY_WEBHOOK_SECRET=...
supabase secrets set HMS_ACCESS_KEY=... HMS_SECRET=... HMS_TEMPLATE_ID=... HMS_SUBDOMAIN=...
supabase secrets set EXOTEL_SID=... EXOTEL_API_KEY=... EXOTEL_API_TOKEN=... EXOTEL_CALLER_ID=...
```
- **Razorpay**: add a webhook to `https://YOUR-PROJECT-REF.supabase.co/functions/v1/payments` for `payment.captured`, using the same webhook secret.
- **100ms**: create a video-conferencing template with recording on, region India, and roles `host` (teacher) and `guest` (student). Other role names can be set with `HMS_TEACHER_ROLE` and `HMS_STUDENT_ROLE`.
- **Exotel**: you need an ExoPhone (virtual number). For the Mumbai cluster, set `EXOTEL_HOST=api.in.exotel.com`.

Until a provider's keys are set, the app says that feature isn't set up yet. Video falls back to the demo class screen.

### 3. Review team tasks (SQL editor)
```sql
-- Teachers waiting for review (documents are in Storage › verification-docs/<teacher id>/)
select p.display_name, t.* from teachers t join profiles p on p.id = t.id
where 'submitted' in (id_check, pan_check, qualification_check, demo_check, police_check);

-- Approve or reject one check (logged in private.staff_access_log)
select private.review_check('TEACHER-UUID', 'police_check', 'approved', 'you@yourcompany.in');

-- Open safety reports and blocked chat attempts
select * from reports where status = 'open' order by created_at;
select * from private.moderation_flags order by created_at desc limit 100;

-- Refunds to issue in the Razorpay dashboard, then mark done
select b.id, b.refund, p.provider_payment_id from bookings b join payments p on p.booking_id = b.id where p.status = 'refund_pending';
update payments set status = 'refunded' where provider_payment_id = 'pay_...';

-- This week's teacher payouts (85%)
select teacher_id, sum(teacher_payout) from bookings
where teacher_payout > 0 and starts_at >= date_trunc('week', now()) group by teacher_id;
```

## Tests
- `npm test`: chat filter (both directions: what must be blocked, and normal study chat that must pass), slots, IST times, minor hours, buffers, payment split, cancellations, rating reveal.
- `supabase/tests/scenario.sql`: 48 + 37 staff checks on a real Postgres database, covering privacy (students can't read phone numbers, insert bookings directly or approve their own checks), booking rules, parent approval and payment, the server chat filter, payouts, hidden ratings and the server-only functions. Run it on a scratch database:
  ```bash
  psql -f supabase/tests/supabase_stub.sql -f supabase/migrations/20261219000001_schema.sql \
       -f supabase/migrations/20261219000002_logic.sql -f supabase/migrations/20261219000003_server_helpers.sql \
       -f supabase/tests/scenario.sql
  ```

## Not built yet (next steps)
- **Recording playback for parents.** Recordings are saved by 100ms. Parents request one from the app, and the safety team sends it. In-app playback needs the 100ms recordings API.
- **Automatic teacher payouts.** Payout amounts are calculated; sending the money (Razorpay Route or Payouts) is manual for now.
- **Stricter video links.** 100ms room-code links can be forwarded. For production, switch to per-user auth tokens with the 100ms SDK.
- **Other gaps:** push notifications, Hindi and regional-language screens, a web admin panel for the review team, and automated KYC through a DigiLocker partner.
- **Legal review.** Have a lawyer review the consent notices, terms, refund policy and DPDP compliance (children's data rules apply from 13 May 2027) before launch.
