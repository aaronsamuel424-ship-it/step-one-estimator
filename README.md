# Step One Estimator

Construction estimating for Step One Development Group: single-family fix and flips and new builds.
Line-item estimates, deal and loan math, draw schedules, and lender budget exports (PDF and Excel).

It is a static web app. It runs in any modern browser, works offline, and installs as an app on
Windows (Edge or Chrome: the install icon in the address bar, or the **Install app** button) and on
phones (Android: Chrome menu > Install app. iPhone: Safari > Share > Add to Home Screen).

## How data is stored

- Every change is saved in the browser first, so the app keeps working offline.
- With sync set up (`config.js`), changes upload to Supabase when you're online and signed in, and
  every device you sign in on sees the same estimates.
- Without sync, estimates stay in that browser. Use **Back up everything** regularly.

## Setting up sync (one time)

1. Create a free project at supabase.com.
2. In **SQL Editor**, run `supabase/schema.sql`.
3. In **Authentication > Sign In / Providers**, turn off **Allow new users to sign up**.
4. In **Authentication > Users > Add user**, create a login for each person (tick **Auto Confirm User**).
5. In **Authentication > URL Configuration**, set **Site URL** to the app's web address (used by password reset emails).
6. Put the **Project URL** and **anon public** key from **Project Settings > API** in `config.js`.

## Files

| File | What it does |
| --- | --- |
| `index.html` | Estimator page |
| `projects.html` | Land, projects and vendors page |
| `styles.css` | Styles shared by those two pages |
| `app.js` | Estimator screens, editing, exports |
| `projects.js` | Project and vendor screens and editing |
| `land.js` | Land screens and editing |
| `pm.js` | Lot pipeline, budget, schedule and vendor paperwork math, starting schedules |
| `calc.js` | Estimate math, starting templates, draw schedule |
| `lender.js` | Lender budget PDF and Excel files |
| `storage.js` | Saving on the device and syncing with Supabase |
| `sw.js` | Offline support. Bump `VERSION` when you change any file |
| `vendor/` | jsPDF 2.5.1, jspdf-autotable 3.8.2, SheetJS 0.18.5, supabase-js 2 |

## Hosting

Any static host works. With GitHub Pages: Settings > Pages > Deploy from branch `main`, folder `/`.

## Deal Desk

`deals.html` is the Deal Desk: for-sale and build-to-rent deal analysis with scenarios, sensitivity,
compare, draw schedule, partnership waterfall, private investor loan, investor proposal PDF and
Excel/CSV exports. It shares the estimator's login and storage. Deals, presets and comments are
stored in the same `estimates` table with row ids prefixed `deals:`, `presets:` and `comments:`,
so no database change is needed. Use "Analyze in Deal Desk" on a build estimate, or pick an
estimate under "Start from" when creating a deal, to carry its costs, price and loan terms over.

## Land

The Land tab (`projects.html#land`) tracks each lot's status, price, price cap, deadlines and open questions.
**Start deal** creates a Deal Desk deal from a lot; the deal keeps the lot's id in `lotId`. Lots are added by hand
or imported from a CSV with a Lot column. They are rows in the same `estimates` table with ids prefixed `lots:`,
so no database change is needed. Everyone with a login can see and change them.

## Projects and vendors

`projects.html` runs the build after the estimate: a dated schedule, budget against actual cost, bids and
contracts with change orders, payments and lien waivers, draws, punch list and daily log. The vendor
directory tracks contacts, insurance, workers' comp, license and W-9 status, and what each vendor is owed
and has been paid. Use "Start project" on an estimate or a deal to carry its costs over.

Projects and vendors are rows in the same `estimates` table, with ids prefixed `projects:` and `vendors:`,
so no database change is needed. This repository is public: keep vendor lists, lots, price caps and backups out of it.
