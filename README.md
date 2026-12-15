# 拾い語 (hiroigo)

拾い語 means "picked-up words". It turns the Japanese you actually run into — a sign, a message, a line from a meeting — into flashcards you review with spaced repetition, and it gives you a place to practice job-interview answers out loud.

It is built for one user first, with every table isolated per user so it can open up later.

Live: [hiroigo.parkerhiphop027.workers.dev](https://hiroigo.parkerhiphop027.workers.dev)

## Features

- **Input**: paste any Japanese and get it broken down, matched against your own cards first.
- **Review**: daily spaced-repetition review with FSRS.
- **Shadow**: play any sentence with natural-sounding TTS and repeat after it.
- **Cards**: your library, including decks imported from Anki. Every card remembers where you met it.
- **Job hunting**: an interview question bank, answer drafts, AI rewrites, and a log of practice reads.

Sign-in is passwordless: passkey first, with Google or an email magic link as backup. It works on phone and desktop and installs as a PWA.

## How it works

The main loop is **input → match your own cards → listen and shadow → save → review**.

1. **Match locally first.** Text is tokenized in the browser and matched against cards you already have.
2. **Fill gaps cheaply.** Unknown words are looked up in a built-in JMdict dictionary. AI analysis runs only when nothing matches or you ask for it.
3. **You decide what to save.** AI and the dictionary only suggest. You tap + on what you want.
4. **Generate audio once.** Cloud TTS clips are cached in object storage and replayed, with browser speech as the fallback.
5. **Review with context.** Cards come back on an FSRS schedule, with a badge showing how often you have looked each one up.

## Tech stack

- **App**: Next.js 16 App Router, TypeScript (strict), Tailwind CSS, shadcn/ui, PWA
- **Backend**: Supabase (Postgres with row-level security, Auth with passkeys)
- **Hosting**: Cloudflare Workers via vinext, with R2 for audio
- **AI and speech**: Gemini for analysis and TTS, behind swappable provider interfaces
- **Language data**: JMdict, in-browser tokenization, FSRS scheduling
- **Tests**: Vitest, Playwright, pgTAP; CI deploys from `main` after tests pass

## Getting started

```bash
pnpm install
pnpm db:start
pnpm env:local
pnpm dev
```

Open [http://localhost:3847](http://localhost:3847). You need Node.js 22+, pnpm 10, and Docker. Full setup, scripts, and tests are in [docs/development.md](docs/development.md).

## Documentation

- [Product spec](docs/product/spec.md) and [slice index](docs/product/slices/README.md)
- [Local development](docs/development.md) and [production operations](docs/operations.md)
- [Auth](docs/auth.md), [AI](docs/ai.md), [TTS](docs/tts.md), [Cloudflare deployment](docs/cloudflare.md)
- [Agent instructions](AGENTS.md)
