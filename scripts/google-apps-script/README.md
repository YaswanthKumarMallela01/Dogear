# Dogear Daily 6:00 AM Meanings Email (Google Apps Script)

Because Cloudflare Pages cannot run scheduled cron jobs or open raw SMTP sockets directly, this standalone **Google Apps Script** sends you **4 saved words every morning at 6:00 AM** directly via Gmail (`MailApp.sendEmail`) — **no App Password or SMTP setup required**, and **no Gemini or Supabase secret keys ever enter Dogear's frontend bundle or GitHub**.

Each word arrives formatted in Dogear's warm parchment theme with a personal morning greeting:
- **Good morning, \<your name\>!** (when `READER_NAME` is set)
- **Word** (plus book title and page number)
- **Simple English meaning** (plain everyday language, generated via Gemini with automatic fast model fallback: `gemini-3.5-flash-lite` → `gemini-3.1-flash-lite` → `gemini-3.8-flash` → `gemini-flash-latest`)
- **Paragraph** (a natural 3–4 sentence paragraph using the word, highlighted for quick review)

Words rotate fairly so you see every saved word before any word repeats (and if Gemini is temporarily unavailable, the script keeps those words eligible for the next morning).

---

## Setup Steps (5 minutes)

### 1. Create the Apps Script project
1. Open [https://script.google.com](https://script.google.com) signed into your sender Gmail account (e.g., `dogear.library@gmail.com`).
2. Click **New project** and rename it `Dogear Daily Words`.
3. Replace the default `Code.gs` contents with the contents of [`daily-meanings-digest.gs`](./daily-meanings-digest.gs).
4. Click **Save** (`Ctrl+S`).

### 2. Set your timezone to match your morning
1. Open **Project Settings** (gear icon on the left).
2. Set **Time zone** to your local timezone (e.g., `(GMT+05:30) India Standard Time - Kolkata`).

### 3. Add Script Properties (keep secrets private here)
Still in **Project Settings**, scroll to **Script Properties → Add script property** and add:

| Property | Value |
| --- | --- |
| `SUPABASE_URL` | Your Supabase project URL (`https://xxxx.supabase.co`, same as `VITE_SUPABASE_URL`) |
| `SUPABASE_SECRET_KEY` | Your Supabase **Secret key** (`sb_secret_...`) from **Project Settings → API Keys** (legacy `service_role` JWT also works) |
| `DOGEAR_USER_ID` | Your user UUID from **Supabase Dashboard → Authentication → Users** (the row matching your Dogear account) |
| `GEMINI_API_KEY` | Your API key from [Google AI Studio](https://aistudio.google.com/apikey) |
| `RECIPIENT_EMAIL` | Your email address where the morning digest should arrive |

Optional properties:
- `READER_NAME` — your first name (e.g., `Yaswanth`) so the email greets you with **Good morning, Yaswanth!**.
- `GEMINI_MODEL` — optional primary model override (defaults to `gemini-3.5-flash-lite`, then automatically falls back through `gemini-3.1-flash-lite`, `gemini-3.8-flash`, and `gemini-flash-latest` on 503/429/404).
- `WORDS_PER_EMAIL` — defaults to `4`.

> **Prerequisite:** Make sure both `supabase/migrations/202612200002_word_definitions.sql` and `supabase/migrations/202612270001_service_role_digest_grants.sql` have been applied in Supabase SQL Editor (so `service_role` has read-only `SELECT` access to `word_definitions` and `books`), and confirm your saved meanings show **Synced** in Dogear (**Account → Saved meanings**).

### 4. Test & authorize once
1. Return to the **Editor** tab (`< >`).
2. Select **`previewDailyMeaningsDigest`** from the function dropdown and click **Run** (approve Google's one-time permissions prompt for external requests and sending email). Check the **Execution log** to preview the 4 words, meanings, and paragraphs.
3. Select **`sendDailyMeaningsDigest`** and click **Run** to confirm the real email lands cleanly in your inbox.

### 5. Schedule it for 6:00 AM daily
1. Select **`installDaily6amTrigger`** and click **Run** once (creates a daily `6:00–7:00 AM` time-driven trigger in your configured timezone).
2. You can inspect or adjust it anytime under **Triggers** (clock icon on the left).

> If you ever want to restart the word rotation from the beginning, run `resetDigestHistory`.
