# C3 Studio — WhatsApp Chatbot (Production, Meta Cloud API)

Production-ready WhatsApp chatbot for C3 Studio. It collects customer gifting
inquiries step-by-step, suggests hamper catalogs/products, and uses
**Google Gemini** for general FAQ questions once the main flow is done.

This version connects **directly to Meta's WhatsApp Cloud API** — no Twilio,
no sandbox. The client's real WhatsApp Business number sends and receives
these messages.

**👉 For the full step-by-step setup (Meta app, permanent token, Render
deployment, going live) see [`DEPLOYMENT_GUIDE.md`](./DEPLOYMENT_GUIDE.md).
Read that file top to bottom before doing anything else.**

---

## 📁 Project Structure

```
c3studio-bot/
├── server.js               # Express app + conversation flow + Meta webhook
├── sessionStore.js         # In-memory session storage (with cleanup)
├── geminiService.js        # Gemini API for FAQ answers only
├── metaWhatsappService.js  # Sends messages via Meta WhatsApp Cloud API
├── package.json
├── .env.example
├── .gitignore
├── README.md
└── DEPLOYMENT_GUIDE.md      # <-- Full setup guide, start here
```

## 💬 How the Bot Works

1. Customer messages the client's WhatsApp number → bot greets them and asks
   for **budget per hamper**.
2. Bot asks **one question at a time**: budget → quantity → event date →
   occasion → delivery location.
3. Once all details are collected, they're logged to the server console as
   a captured lead (`session.data` has everything: phone, budget, quantity,
   eventDate, occasion, location) — see the note in `server.js` at that step
   if you want to wire this up to storage later.
4. Bot sends relevant **catalog links** based on occasion/budget, plus the
   general **items menu**.
5. Bot asks for a **budget range** and shows matching **product reels**.
6. Bot sends **customization info**, **food items list**, and a **final
   message** with studio details.
7. After that, any further questions are answered using **Gemini** (FAQ mode
   only — it never controls the structured flow).

## 🧠 Production Notes

- Conversation state is stored **in memory** per phone number. This is fine
  for one server instance. If the server restarts, all in-progress and
  completed conversations reset — since leads aren't currently persisted
  anywhere outside the server logs, restarting the server does lose that
  history. If leads need to survive restarts, that's the first thing worth
  adding (a database, or even re-adding Sheets).
- Every incoming webhook request is verified against Meta's
  `X-Hub-Signature-256` header before being processed — requests that don't
  come from Meta are rejected with `401`.
- Duplicate webhook deliveries (Meta sometimes resends the same event) are
  detected and skipped using the WhatsApp message ID.
- Non-text messages (images, voice notes, stickers) get a polite text-only
  nudge instead of breaking the flow.
- The server validates required environment variables on startup and exits
  immediately with a clear error if any are missing — it will never
  silently run half-broken.

## 🔒 Security Checklist Before Going Live

- [ ] `.env` is never committed to git (already covered by `.gitignore`)
- [ ] `WHATSAPP_TOKEN` is a **permanent System User token**, not the 24-hour
      quickstart token
- [ ] `META_APP_SECRET` and `META_VERIFY_TOKEN` are set correctly
- [ ] Gemini API key is a **fresh** key (rotate if it was ever shared/exposed)
