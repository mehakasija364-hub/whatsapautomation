# Complete Deployment Guide — C3 Studio WhatsApp Bot

Follow this in order. Don't skip steps — each one unlocks the next.
Total time: roughly 2–3 hours if the client responds quickly to verification
requests (Meta business verification can take longer, sometimes 1–3 days —
start that part early).

---

## Part 0 — What you need from the client before you start

Ask the client (C3 Studio) for these **before** you begin Meta setup:

1. **A phone number dedicated to WhatsApp Business** that is NOT currently
   active on regular WhatsApp or WhatsApp Business app. Meta will send an
   OTP to this number during setup, and once it's connected to the Cloud
   API, it can't run the regular WhatsApp app anymore. This is usually a
   new SIM or a spare number the client isn't using in the WhatsApp app.
2. **Business details**: legal business name, address, and a business
   email — needed if you go through Meta's business verification (highly
   recommended, unlocks higher messaging limits — details in Part 5).
3. Confirmation they're okay with **you** creating/managing the Meta
   Business Manager and App on their behalf, or access to their existing
   one if they already have a Meta Business Suite / Facebook Page.

---

## Part 1 — Gemini API Key

1. Go to [Google AI Studio](https://aistudio.google.com/app/apikey).
2. Create a new API key (use a fresh one — don't reuse any key that was
   ever shared in a chat, screenshot, or committed to git).
3. Save it as `GEMINI_API_KEY`.

---

## Part 2 — Meta / WhatsApp Cloud API Setup

This is the main part. Take your time here.

### 2.1 Create a Meta Business Account (if the client doesn't have one)

1. Go to [business.facebook.com](https://business.facebook.com/) and create
   a Business Portfolio for C3 Studio (needs a Facebook account to log in
   — use your own or the client's, whoever will manage it long-term).

### 2.2 Create a Meta App

1. Go to [developers.facebook.com/apps](https://developers.facebook.com/apps/).
2. Click **Create App** → choose **"Other"** → select **Business** as the
   app type → give it a name like "C3 Studio Bot".
3. Link it to the Business Portfolio you created in 3.1.
4. On the app dashboard, find **WhatsApp** under "Add products to your app"
   and click **Set up**.

### 2.3 Connect the client's real phone number

1. In the WhatsApp product page, go to **API Setup** (or **Configuration**
   depending on the current Meta UI).
2. You'll see a Meta **test number** already there — this is only for
   quick testing, skip relying on it for production.
3. Click **Add phone number**, enter the client's dedicated business number
   (from Part 0), verify it via the OTP sent to that number.
4. Once verified, note down:
   - **Phone Number ID** → this is your `WHATSAPP_PHONE_NUMBER_ID`
   - **WhatsApp Business Account ID (WABA ID)** → save as
     `WHATSAPP_BUSINESS_ACCOUNT_ID` (optional, for reference)

### 2.4 Generate a permanent access token (System User)

The token shown by default on the API Setup page **expires in 24 hours** —
do not use it in production.

1. Go to **Business Settings** (in Meta Business Suite, gear icon).
2. In the left sidebar, find **Users → System Users**.
3. Click **Add** → create a new system user (Admin role) → name it e.g.
   "c3studio-bot-system-user".
4. Select the system user → **Assign Assets**:
   - Under **Apps**, select your app → toggle **Manage app** (Full control).
   - Under **WhatsApp Accounts**, select the client's WABA → toggle
     **Manage WhatsApp Business Account** (Full control).
5. Click **Generate New Token** on the system user:
   - Select your app.
   - Choose token expiration: **Never**.
   - Select permissions: `whatsapp_business_messaging` and
     `whatsapp_business_management`.
6. Copy the generated token immediately — Meta only shows it once. This is
   your `WHATSAPP_TOKEN`.

### 2.5 Get your App Secret

1. In your Meta App dashboard → **App Settings → Basic**.
2. Find **App Secret**, click **Show**, copy it → this is `META_APP_SECRET`.

### 2.6 Choose a webhook verify token

Make up any random string yourself (e.g. generate one with
`openssl rand -hex 16` in a terminal, or just type a long random phrase).
This is `META_VERIFY_TOKEN`. You'll enter this exact value in two places
later: your Render environment variables, and the Meta webhook config page.
It doesn't come from Meta — you invent it.

---

## Part 3 — Deploy to Render

### 4.1 Push the code to GitHub

1. Create a new **private** GitHub repository (private is important — this
   code will reference the client's business, keep it private).
2. Push this project folder to it. Make sure `.env` is NOT included (the
   `.gitignore` already excludes it, but double check with
   `git status` before your first commit).

### 4.2 Create the Render Web Service

1. Go to [render.com](https://render.com/) and sign in (GitHub login is
   easiest).
2. **New → Web Service** → connect the GitHub repo you just pushed.
3. Configure:
   - **Name**: `c3studio-whatsapp-bot` (or anything)
   - **Region**: choose one close to India (e.g. Singapore) for lower
     latency.
   - **Branch**: `main`
   - **Runtime**: Node
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Instance Type**: Starter is enough for this bot's traffic level. Do
     **not** pick a plan with multiple instances/autoscaling — this bot's
     session storage assumes a single instance (see README).

### 4.3 Add environment variables

In the Render dashboard for this service → **Environment** tab → add each
variable from your `.env.example` with real values:

```
WHATSAPP_TOKEN=<the permanent token from step 3.4>
WHATSAPP_PHONE_NUMBER_ID=<from step 3.3>
WHATSAPP_BUSINESS_ACCOUNT_ID=<from step 3.3>
WHATSAPP_API_VERSION=v21.0
META_VERIFY_TOKEN=<the random string you made up in step 3.6>
META_APP_SECRET=<from step 3.5>
GEMINI_API_KEY=<from Part 1>
```

4. Click **Create Web Service**. Render will build and deploy — wait for
   the "Live" status. Note your service URL, something like:
   `https://c3studio-whatsapp-bot.onrender.com`

### 4.4 Verify it's running

Open `https://your-app-name.onrender.com/` in a browser — you should see:
`C3 Studio WhatsApp bot is running ✅`

If not, check the **Logs** tab on Render — the server validates all
required env vars on startup and will print exactly which one is missing
if something's wrong.

---

## Part 4 — Connect Meta's Webhook to Render

1. Back in your Meta App dashboard → **WhatsApp → Configuration**.
2. Under **Webhook**, click **Edit**.
3. **Callback URL**: `https://your-app-name.onrender.com/webhook`
4. **Verify Token**: paste the exact same `META_VERIFY_TOKEN` you set in
   Render.
5. Click **Verify and Save**. Meta will call your `/webhook` (GET) — if it
   returns the challenge correctly (which our code does), you'll see a
   green success confirmation.
6. Below that, under **Webhook fields**, click **Manage** and subscribe to
   the **`messages`** field. This is what triggers your bot on incoming
   customer messages.

---

## Part 5 — Test End to End

1. From your own phone, send a WhatsApp message to the client's business
   number.
2. You should get the greeting message within a few seconds.
3. Walk through the full flow (budget → quantity → date → occasion →
   location → budget range) and confirm:
   - Render's **Logs** tab shows a `New lead captured:` line after you send
     the location, with all the collected details.
   - Product links appear correctly for the budget range you pick.
   - After the flow ends, asking a random question (e.g. "do you deliver
     to Gurgaon?") gets a Gemini-generated reply.
4. Check Render's **Logs** tab while testing — you'll see each incoming
   message logged, which is useful for debugging.

---

## Part 6 — Business Verification & Messaging Limits (Important)

By default, a new WhatsApp Business number can send messages to only
**250 unique customers per 24 hours**. This is usually fine for launch, but
as the client's outreach grows, you'll want to raise it:

1. In Meta Business Settings → **Business Info**, complete **Business
   Verification** (submit business documents — registration certificate,
   GST, etc.). This can take anywhere from a few hours to a few days.
2. Once verified, and as the number maintains a good "quality rating"
   (customers not blocking/reporting it), Meta automatically raises the
   messaging limit tier (250 → 1,000 → 10,000 → unlimited).

**One more compliance note**: since January 2026, Meta prohibits
open-ended "general purpose AI chatbot" use on WhatsApp Business numbers.
This bot is fine — it's a task-specific bot for a clear business purpose
(collecting gifting inquiries and answering product FAQs), which is
explicitly allowed. Just don't repurpose it later into an open-ended
general chatbot on the same number without checking current Meta policy.

---

## Part 7 — Handing Off to the Client

Things the client should know:

- The bot works on their real WhatsApp Business number — no more "join
  sandbox" codes needed, customers just message the number directly.
- New leads (budget, quantity, date, occasion, location) currently show up
  in the server logs on Render only — nothing is saved permanently yet. If
  the client wants leads collected somewhere durable (a spreadsheet, CRM,
  or a Slack/email alert), that's a small follow-up addition.
- If they ever want to change any of the static messages, catalog links,
  or product prices, those all live in clearly labeled constants at the
  top of `server.js` — no need to touch the conversation logic.
- The `WHATSAPP_TOKEN` (Part 2.4) does not expire, but if it's ever
  regenerated or revoked in Meta Business Settings, the bot will stop
  sending messages until it's updated in Render's environment variables.

---

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Webhook verification fails in Meta | `META_VERIFY_TOKEN` mismatch between Render and Meta | Make sure both are the exact same string, no extra spaces |
| Render logs show `FATAL: Missing required environment variable(s)` | An env var wasn't saved in Render | Recheck the Environment tab, re-deploy after saving |
| Bot doesn't reply at all | Webhook not subscribed to `messages` field | Recheck Part 5, step 6 |
| `401` in logs for incoming webhooks | `META_APP_SECRET` is wrong | Recopy from App Settings → Basic |
| Messages fail to send, error mentions token | `WHATSAPP_TOKEN` expired or wrong | Regenerate a permanent System User token (Part 2.4) — the 24h quickstart token was likely used by mistake |
| FAQ replies are always the generic fallback | `GEMINI_API_KEY` missing/invalid | Recheck Part 1 |
