# WorkBuddy – Speak It. Save It. Settle It.

A voice-first job and payment book for independent electricians, plumbers, carpenters and other local service workers in India. Speak in Tamil, Indian English or a Tamil–English mix; WorkBuddy turns it into a job record, asks for anything missing, reads it back and saves only after you say yes.

## Runs with no secret keys

Clone it and run it. With no environment variables the app starts in **offline demo mode**:

- jobs are stored in the browser (localStorage),
- speech is understood by an on-device language engine (`src/lib/interpret.local.ts`),
- speech recognition and speech output use the browser's built-in Web Speech API.

Totals and balances are always computed by one deterministic helper (`src/lib/money.ts`), never by a language model.

## Run it

```bash
bun install        # or: npm install
bun run dev        # or: npm run dev
```

Open http://localhost:8080 in Chrome or Edge (best Web Speech support) and allow the microphone.

```bash
bun run test       # unit tests: money, offline store, on-device interpreter, voice lifecycle
```

## Demo script (about 2 minutes)

1. Tap the mic: *"I need to repair two ceiling fans for Ravi. Labour charge is 800 rupees."*
2. When asked for the date: *"By Friday."*
3. On the read-back: *"Yes, save it."* → "Job saved successfully".
4. *"Ravi also asked me to replace one fan regulator for 200 rupees."* → total ₹1,000 → *"Yes."*
5. *"Ravi paid 500 rupees as advance."* → *"Yes."* → "Payment updated. ₹500 remaining."
6. *"Who still owes me money?"* / *"Show my pending jobs."* / *"What work do I have due tomorrow?"*
7. Tap **WhatsApp** or **Copy link** on a job card to share a read-only summary (`/share/<token>`).
8. Tamil works too: *"Ravi ku fan repair ainooru"*, *"sari"*, *"vendaam"*.

Use **Load example jobs** for a ready-made dashboard. Without a microphone, type into the text box instead.

## Optional: connect a real backend

Copy `.env.example` to `.env` and fill in a Supabase URL and publishable key. Jobs are then stored in the database (schema in `drizzle/`) and speech is interpreted by the hosted language model. Never commit `.env`.

## Stack

React + TanStack Start, Tailwind CSS, Web Speech API, optional Supabase and hosted LLM, Vitest.
