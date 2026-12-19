# Expense Tracker

Bill-capture app for field workers, installable on old Android phones as a home-screen app (PWA). No app store, no build step.

- **Worker screen** (`index.html`): photo of bill -> amount -> category -> Submit. Works offline: bills queue on the phone and upload when signal returns
- **Admin screen** (`admin.html`): login, every bill by project with photos, automatic bill reading (OCR in the browser - total, vendor, date, category guess), mismatch flags vs what the worker typed, approve / reject / re-categorise, totals by project x category, CSV export

Categories: Fuel, Fertilizer, Pharmacy, Food, Transport, Others (edit in `config.js`)

## Stack
- Hosting: GitHub Pages (static)
- Database + photo storage: Supabase free tier (Postgres + private bucket)
- Bill reading: Tesseract.js, runs in the admin's browser - no AI key needed

## Setup (10 min, once)
1. Create a free project at https://supabase.com
2. SQL Editor -> paste `supabase/schema.sql` -> change `admin@example.com` to the admin email -> Run
3. Authentication -> Users -> Add user -> same admin email + a password
4. Authentication -> Sign In / Providers -> turn **off** "Allow new users to sign up"
5. Project Settings -> API -> copy Project URL and `anon` public key into `config.js`, set your project names in `PROJECTS`, commit

## Put it on a worker's phone
1. Open `https://<user>.github.io/expense-tracker/` in Chrome on the phone
2. Menu (3 dots) -> **Add to Home screen**
3. Long-press the home screen -> Widgets is not needed - the icon opens straight to the camera form

Very old phones (Android 4.4 and below) without a recent Chrome: the page still works in the browser, the home-screen shortcut opens it in a tab

## Security model
- Phones use the public anon key and can only **insert** bills and upload photos - they cannot read anything
- Only emails listed in `public.admins` can read bills and photos
- Photos are in a private bucket, shown to the admin through 1-hour signed links

## Next steps
- Swap OCR for Claude vision via a Supabase Edge Function for higher accuracy on Arabic / handwritten bills
- Per-worker PIN, project budgets, monthly email report
