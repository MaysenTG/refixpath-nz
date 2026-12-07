# RefixPath NZ

Client-side New Zealand mortgage repayment calculator. Enter a loan (including splits), optional extras and lump sums, then compare refix strategies under flat, rising, falling or custom interest-rate paths. Each strategy is simulated period by period with a new repayment at every refix.

Nothing you type leaves the browser. No sign-up, no backend, no cookies required.

**Not financial advice.** Results are estimates; see the in-app disclaimer.

## Features

- **Simple mode** (default): amount, rate, term and frequency, like a typical bank / Sorted calculator, with optional extra repayments
- **Advanced mode**: splits, rate paths and strategy comparison
- Weekly / fortnightly / monthly repayments (true frequency, not half-monthly)
- Up to five split portions (fixed or floating) with roll-to terms
- Rate paths: Flat, Rising, Falling, Custom, applied at each refix
- Side-by-side strategy comparison (total interest, repayment range, horizon balance, payoff)
- Regular extras and dated lump sums
- Charts (repayment, balance, cumulative interest) with data-table alternatives
- Amortisation table (year and portion filters)
- Shareable URL hash state and CSV export
- Editable dated rate snapshot (7 December 2026)

Design direction: [DESIGN.md](DESIGN.md). Full product spec: [docs/spec.md](docs/spec.md).

## Stack

React + Vite + TypeScript. Calculation engine in `src/engine/` (pure modules, `decimal.js`). Unit tests with Vitest.

## Run locally

```bash
npm install
npm run dev
```

## Test

```bash
npm test
```

Covers the worked examples in `docs/spec.md` §12 (annuity, frequencies, refix paths, extras, keep-higher, floating steps).

## Build

```bash
npm run build
```

Outputs a static site to `dist/`. Suitable for Cloudflare Pages with:

- **Build command:** `npm run build`
- **Output directory:** `dist`

No SPA `_redirects` file is needed: the app is a single page with hash-based state (no client router).

## Deploy note

Deployment to Cloudflare Pages is handled separately. This repo does not include CI deploy workflows.
