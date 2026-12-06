# RefixPath NZ — build spec

A client-side New Zealand mortgage repayment calculator. Its job is to make a slow, spreadsheet-heavy chore easy: work out repayments on a whole loan (including splits), then see how those repayments, total interest and the payoff date change if rates move over time.

This document is the implementation spec. Build only the MVP unless a later section is marked as required. Do not add accounts, a backend, live rate fetching, or lead-gen forms.

**Suggested stack:** React + Vite + TypeScript, all calculation and state in the browser, deployable to Cloudflare Pages. Deploy on push to `main`. No preview deployments.

**Product name:** RefixPath NZ  
**Scope:** one focused web app, buildable in a single agent session.

---

## 1. Product summary

New Zealand home loans are almost always table (principal-and-interest) loans. The rate is usually fixed for 6 months to 5 years, then the bank recalculates the repayment on the remaining balance and remaining term at whatever rate is on offer. Many borrowers split the loan into portions on different terms, plus a small floating slice for lump sums.

Existing free tools either:

- assume today’s rate lasts for the entire remaining term (almost every bank calculator, Sorted, MoneyHub, Squirrel, Opes, mortgages.co.nz, interest.co.nz / Calculate.co.nz), or
- compare terms using a simple average / a single “if rates rise 2% at the next refix” shock (KiwiSwitch, RateMate’s What-If tab).

RefixPath NZ is an overall repayment calculator first, with rate-path scenarios as the feature that existing tools lack: the user enters the loan, optional splits, optional lump sums and extra repayments, then compares a few refix strategies under flat, rising, falling or custom future rates. Each strategy is simulated period by period, with a new repayment calculated at every refix. Results show total interest, the repayment range over time, the balance at a chosen horizon, and the payoff date.

Nothing the user types leaves the device. No sign-up. State lives in the URL so a couple can share a scenario.

This is a calculator, not a broker or a bank. It does not recommend a lender or a term.

---

## 2. Target users

- NZ homeowners whose fixed term is ending in the next 60 days (the usual window banks give you to compare), or who are splitting a new loan.
- Anyone who wants a clear repayment number today (weekly, fortnightly or monthly) and a sense of how that number could move when portions roll off.
- Couples comparing “all 1-year vs all 3-year vs a split” under a couple of “what if rates do this” stories, without a spreadsheet.

Not in scope for the first version: first-home borrowing-power / serviceability, bank-by-bank live rate shopping, cashback vs break-fee refinance advice, or property-investment cashflow.

---

## 3. MVP vs later

### 3.1 MVP (must ship)

- Loan amount, remaining term, repayment frequency (weekly / fortnightly / monthly).
- One or more split portions (max 5). Each portion is fixed (term + rate) or floating (rate). Portion amounts must sum to the loan.
- When a fixed portion ends, it rolls into a new fix of the same term (user can change the roll-to term per portion) at the rate given by the selected rate path for that term on that date. A floating portion follows the floating path when the path says the floating rate changes, and its repayment is recalculated then.
- Rate-path scenarios: **Flat**, **Rising**, **Falling**, and **Custom**. Applied at each refix (and at floating change dates), not as a one-off shock.
- Side-by-side comparison of 2–4 strategies (preset: all 1-year rolling, all 2-year, all 3-year, 50/50 1-year + 3-year, plus a custom copy of the current portions). Same loan, same path, different structures — and the ability to flip the path and see the same structures again.
- Comparison metrics: total interest over a chosen horizon (default 5 years) and over the full remaining term; repayment range (min / max / starting) over the horizon; balance at the horizon; payoff date / remaining term.
- Regular extra repayments and dated lump sums (assigned to a portion, defaulting to a floating portion if one exists, otherwise the first portion). Default behaviour: keep the scheduled repayment and finish earlier. Optional: recalculate the repayment to keep the original term.
- Optional “keep the current repayment if the new minimum is lower” after a refix or rate cut.
- Charts: repayment over time (one line per strategy), balance over time, cumulative interest.
- Full amortisation table (filterable by strategy and portion), with refix and lump-sum rows marked.
- Shareable URL that captures the full scenario (loan, portions, paths, extras, selected strategies, horizon, frequency).
- CSV export of the amortisation / comparison summary.
- All client-side, no sign-up, no cookies required to use the calculator.
- Dated, editable default rates (snapshot only — see §10). The user can always type their own.
- Visible “not financial advice” disclaimer (§13).

### 3.2 Later (do not build now)

- Offset accounts and revolving credit / flexible loans.
- Interest-only periods and reducing (straight-line principal) loans.
- Break-fee estimator (CCCFA regs 9 and 11), cashback, legal fees, clawback, or “should I switch banks?”.
- Low-equity margin (LEM / LEP) modelling or live LVR checks.
- Fetching live bank rates (would need a backend or a third-party API).
- Saved accounts, email rate alerts, or lead-gen “talk to a broker” funnels.
- Day-by-day interest accrual as a toggle (document the rule in §5.3 so it can be added later). MVP uses the standard period-rate method banks’ own calculators use.
- Serviceability / how much can I borrow.

---

## 4. UX layout

Single page, two columns on desktop, stacked on mobile.

**Top bar:** name “RefixPath NZ”, frequency toggle (Weekly / Fortnightly / Monthly) that updates every figure, a “Copy link” button, and “Export CSV”.

**Left column — inputs**

1. **Your loan:** amount (NZD), remaining term (years + months, max 40 years), start date (defaults to today; used only to label the schedule and lump-sum dates). Optional current regular repayment, if the user already has one (used as the starting scheduled repayment until the first recalculation; if omitted, calculate the minimum from the portions).
2. **Portions:** a short list. Each row: amount (or % of loan), type (fixed / floating), fixed term if fixed (6 months, 1 year, 18 months, 2, 3, 4, 5 years), current rate (% p.a.), “when this ends, roll into” (same term by default). Buttons: add portion, split remaining, remove. A live total shows any cents still unallocated; the Compare action is blocked until portions sum to the loan amount (tolerance $0.01).
3. **Rate path:** tabs or a radio: Flat / Rising / Falling / Custom.
   - Flat: future refixes use the “today” rate the user entered for that term (see the small “term rate card” — one rate per product: 6m, 1y, 18m, 2y, 3y, 4y, 5y, floating). Pre-filled from the dated snapshot in §10, all editable.
   - Rising / Falling: a step of N percentage points per year (default 0.25), applied as a parallel shift to every term’s today-rate, based on whole years elapsed at the refix date. Clamp each result to 0.00%–20.00%. Show a one-line preview: “Year 1 1-year rate would be 5.24%”.
   - Custom: a small grid, rows = years 0–10 (year 0 is today), columns = each term. Year 0 is the term rate card. The user can type any later cell. Missing years hold the last entered value. Beyond year 10, hold the year-10 value.
4. **Extras:** extra amount per repayment period (applies to a chosen portion, or spread pro-rata — default: first floating portion, else pro-rata). Lump sums: date, amount, portion. A short note: “Fixed portions usually cap extra repayments (often around 5% of the balance a year). Check your loan terms. This calculator does not enforce those caps or estimate break fees.”
5. **Options:** checkbox “If the new minimum repayment is lower, keep paying the old amount.” Horizon slider or select: 3 / 5 / 7 / 10 years (default 5) for the comparison cards; the full-term figures always appear as well.

**Right column — results**

1. **Strategy picker:** up to four named strategies as cards or tabs. Defaults after first Calculate: “All 1-year”, “All 2-year”, “All 3-year”, and “Your structure” (the portions as entered). The 50/50 1-year + 3-year preset is available from a “Add strategy” menu. The user can rename, duplicate, or edit a strategy’s portions independently of the inputs (editing a strategy should not overwrite the left-column portions until they click “Use this as my structure”).
2. **Comparison table** (the first thing people should see):

   | Strategy | Starting repayment | Repayment range (horizon) | Interest over horizon | Balance at horizon | Interest over full term | Paid off |
   |----------|--------------------|---------------------------|------------------------|--------------------|-------------------------|----------|

   Highlight the lowest horizon interest and the lowest max repayment, separately (they will not always be the same strategy). Never highlight a row as “recommended”.
3. **Charts** under the table. If the user prefers reduced motion, skip animation and rely on the table. Every chart has a data table (visually adjacent or in a details/summary) so colour is not the only encoding — use line patterns or labels as well as colour.
4. **Amortisation table:** period, date, portion name, opening balance, rate, interest, scheduled repayment, extra / lump, principal, closing balance, event (refix / rate change / lump / paid off). Pagination or year grouping is fine; do not freeze the tab by rendering 30 years × 5 portions × 52 weeks at once — virtualise or show one year at a time with a year selector.
5. **Disclaimer** pinned at the bottom of the results, and repeated in a short line under the comparison table.

Empty state: a worked example already filled in (the §12.6 loan) so the first screen is a real comparison, with a “Reset to example” and “Start from a blank loan” link.

Tone: short labels, NZ English (organisation, amortisation, colour), dollars with thousands separators, rates to two decimal places, repayments to the cent.

---

## 5. Exact calculation rules

Implement the engine as a pure TypeScript module with no DOM imports, and unit-test it against §12. Use `number` with care, or preferably decimal-safe arithmetic (for example `decimal.js`) so cent rounding is deterministic. Do not use JavaScript money math like `0.1 + 0.2` unguarded and then round only at the end in an ad hoc way.

### 5.1 Table loan repayment (minimum scheduled amount)

Most NZ home loans are table loans: a constant repayment for as long as the rate and remaining term are unchanged. Each repayment covers that period’s interest first; the rest reduces principal.

The minimum repayment is the standard annuity:

\[
A = P \times \frac{r}{1 - (1 + r)^{-n}}
\]

- \(P\) = current portion balance
- \(n\) = remaining number of repayments, including the one about to be made
- \(r\) = period rate = annual interest rate (as a decimal) ÷ payments per year
- Payments per year: monthly = 12, fortnightly = 26, weekly = 52

If the annual rate is 0, \(A = P / n\).

This is the method BNZ documents on its calculator (“for monthly repayments, this calculator works out interest as if every month has the same number of days”) and the method used for the Credit Contracts and Consumer Finance Regulations 2004 repayment example in §12.1.

**True frequency, not a sliced monthly amount.** A fortnightly repayment is the formula with 26 payments a year, not the monthly repayment divided by two. A weekly repayment uses 52. In the UI, show a one-line aside when fortnightly or weekly is selected:

> A true fortnightly repayment is the amount the bank would set for 26 payments a year. Paying *half the monthly amount* each fortnight is a different choice: 26 halves equal 13 monthly repayments a year, so you pay an extra month every year and usually finish years sooner. This calculator uses true fortnightly / weekly repayments. The example in §12.4 shows the difference.

### 5.2 Rounding

Banks do not publish a single rounding rule. ANZ’s terms (effective 3 July 2026) say it may round or truncate and that leftovers accrue until they reach a full cent.

RefixPath uses one explicit rule, and must state it under the results:

1. Compute \(A\) at full precision.
2. The **scheduled repayment** is \(A\) rounded **up** to the next cent, so the loan still clears within the remaining term. (`0.00` cents stays `0.00`; any fraction of a cent rounds up. $2,681.053159… becomes $2,681.06.)
3. Interest in the running balance is kept at full precision (or at least 8 decimal places).
4. Display interest, balances and totals to the nearest cent (half-up) in the UI.
5. The **last repayment** of a portion is reduced so the closing balance is exactly $0.00. It will usually be slightly smaller than the scheduled amount (see §12.2: last payment $2,675.38).
6. Never go negative on a balance. If a payment would overpay, truncate the payment to `opening + interest`.
7. Recalculate a scheduled repayment only when the rate actually changes, the remaining term policy changes, or the user asks to recompute after a lump sum. If a portion “refixes” onto the same rate, keep the existing scheduled repayment so the figure does not jitter by a cent.

### 5.3 Interest each period (MVP method)

For MVP, use the **period-rate method**:

\[
\text{interest} = \text{opening balance} \times \frac{\text{annual rate}}{\text{payments per year}}
\]

Then:

\[
\text{principal repaid} = \text{payment} - \text{interest},\quad
\text{closing} = \text{opening} + \text{interest} - \text{payment}
\]

If a payment does not cover the interest (should not happen at the minimum table repayment, but can if someone types a very low override), capitalise the unpaid interest into the balance and flag the row.

**What NZ banks actually do (for the later daily-accrual toggle, and for the disclaimer):** interest is calculated daily and charged monthly. ANZ Home Loan Terms and Conditions, effective 3 July 2026: daily interest = `end-of-day balance × annual rate ÷ 365`, and “we assume the year will always have 365 days.” Interest is charged in arrears on the first business day of the next month and added to the loan, even if repayments are weekly or fortnightly. BNZ, since 5 May 2024, uses the actual number of days in each repayment period for Classic and Standard home loans; the principal-and-interest *repayment stays the same*, only the interest/principal split moves. Over a long term the two methods differ by well under 1%. MVP does not need to walk day by day, but the disclaimer must say repayments are estimates and the bank’s schedule may differ by a few dollars because of daily accrual, payment dates and rounding.

### 5.4 What happens at a refix

When a fixed term ends (after `term length` in the chosen frequency — 12 monthly payments for a 1-year fix, 26 fortnightly payments, and so on):

1. There is no break fee (breaking *early* is out of scope).
2. Look up the path rate for the portion’s **roll-to term** at that date (see §5.6).
3. Unless “keep the current repayment if lower” is on and the new minimum is below the current scheduled repayment, set the new scheduled repayment to the annuity on the **current balance**, the **remaining term of the overall loan**, and the **new rate**, then round up to the cent.
4. If the path has no rate (should not happen if year-hold rules are applied), keep the previous rate and mark the row as “rate held, path missing”.
5. If the remaining term is shorter than the roll-to term, still use the remaining term for the annuity, and note “term longer than years left — repayment uses years left”.
6. If the user entered an existing repayment that is *already* higher than the calculated minimum, use the user’s figure until the next recalculation that produces a higher minimum, or until they turn the “keep” option off and click reset.

If a fixed portion expires and the roll-to type is floating, switch it to floating and follow the floating path from then on.

If the user does nothing in real life, NZ banks typically roll an expired fix onto the floating rate (ANZ and Kiwibank say this explicitly). Offer “roll onto floating” as a roll-to option so someone can cost that outcome, but do not make it the default — default is “same term again”.

### 5.5 Floating portions

The floating rate starts at the amount the user typed. It changes on the dates implied by the path:

- Rising / Falling: once a year, on the anniversary of the start date (month 13, 25, … in a monthly schedule; the equivalent week / fortnight).
- Custom: whenever the floating column changes in the grid.
- Flat: the floating rate never changes unless the user edits it.

Recalculate the floating portion’s repayment when its rate changes, subject to the “keep if lower” option.

### 5.6 Rate paths

A path is a function `(date, product) -> annual rate`, where `product` is one of `6m`, `1y`, `18m`, `2y`, `3y`, `4y`, `5y`, `floating`.

Let `base(product)` be the year-0 rate on the term rate card. Let `t` be whole years elapsed at the refix (or floating-change) date, using the loan start date. Month 13 is `t = 1`.

- **Flat:** `rate = base(product)`.
- **Rising:** `rate = clamp(base(product) + t × step, 0, 0.20)` with default `step = 0.0025` (0.25 percentage points).
- **Falling:** `rate = clamp(base(product) - t × step, 0, 0.20)`.
- **Custom:** `rate = grid[t][product]` if set, else the most recent earlier year for that product, else `base(product)`. For `t > 10`, use year 10.

Paths move each product from its own base (a 3-year rate of 5.49% with a +0.25 pp/year rise is 6.24% after 3 years, not 5.49% + a 1-year increment). This is a planning assumption, not a forecast. Label it: “This is a story you chose, not a prediction.”

Do not invent OCR or swap-rate forecasts. Do not auto-shape a path from official cash rate decisions.

### 5.7 Strategies

A strategy is a list of portions that sum to the same loan amount and share the same remaining term, extras options, start date and path. Strategies differ by how the loan is carved up and what each portion rolls into.

When building the “All 1-year” preset, put the whole balance on a 1-year fix at the card’s 1-year rate, rolling into 1-year again. Same idea for 2-year and 3-year. “50/50 1-year + 3-year” splits the balance in half (cents to the first portion). “Your structure” clones the left-column portions.

Each portion is simulated independently (as Sorted recommends and as banks administer splits), then repayments, interest and balances are summed for the strategy totals. If one portion pays off early, the strategy’s total repayment drops by that portion’s scheduled amount.

### 5.8 Extra repayments and lump sums

- A regular extra is added to every scheduled repayment of the chosen portion(s) until the portion is cleared.
- A lump sum is applied on the first repayment date on or after the lump date, as an additional reduction of principal on that payment date (after that period’s interest is charged).
- Default: do **not** recalculate the scheduled repayment, so the loan shortens.
- Optional: after the lump, recalculate the annuity on the new balance over the original remaining term.
- A lump larger than `opening + interest` of that portion clears the portion; do not automatically move leftover cash to another portion unless the user has ticked “spill leftover to next portion”.
- Extras never increase the balance.

### 5.9 Horizon vs full term

Run every strategy until the loan is paid off, or until the remaining term is exhausted (if the repayment is somehow too low, stop at term and report a leftover balance in red).

Horizon metrics use the first `H` years of that schedule only (`H × payments per year` periods). If the loan is paid off before the horizon, the range and interest are over the shorter life, and the horizon balance is $0.

Full-term interest is the sum of interest until payoff. The payoff date is the date of the last non-zero payment.

### 5.10 Comparison and charts

Use the same path and the same extras for every strategy in a comparison. Changing the path recalculates all strategies.

Do not average rates. Do not multiply a repayment by 1.2 as a proxy for a 20% rate rise. Every figure comes from the period-by-period engine.

---

## 6. Edge cases

Handle all of these explicitly in the engine and, where relevant, in the UI:

- Portion amounts do not sum to the loan: block calculation, show the difference.
- More than 5 portions: prevent adding another.
- Remaining term < 1 payment period, or term longer than 40 years: reject.
- Rate outside 0.00%–20.00%: reject the input (paths clamp; typed rates should be corrected by the user).
- Zero rate: repayment is principal / remaining payments, interest is $0 (see §12.8).
- Fixed term longer than years left: allow, use years left for the annuity, show a note.
- Roll-to term whose card rate is blank: fall back to the closest longer term’s rate, then the closest shorter, and flag it.
- Lump sum or extra larger than the portion: clear the portion, do not go negative.
- Start date on 29–31 January etc.: for labelling only in MVP (period method does not care); if a later daily mode is added, use actual calendars.
- Frequency change: convert the same loan and path into 12 / 26 / 52 period grids from the start; do not try to “splice” mid-schedule. Recalculate.
- “Keep higher repayment” plus a later rate *rise*: the scheduled repayment must step up if the new minimum exceeds the kept amount.
- Last payment rounding, and a portion that would otherwise leave a 0.1 cent balance: force $0.00 as in §5.2.
- Very large loans (e.g. $5,000,000) and very small ones (e.g. $1,000): still precise to the cent.
- Custom path with a gap year: hold the previous year’s rate.
- Floating-only loan: no refix events; rate changes follow the floating path only.
- Strategy with one portion paid off mid-horizon: totals drop correctly; charts continue for the remaining portions.

---

## 7. Accessibility

- Aim for WCAG 2.2 AA.
- Every input has a visible `<label>`. Errors are text, not colour alone, and are linked with `aria-describedby`.
- Comparison highlights use a label (“lowest interest”, “lowest peak repayment”) as well as a background.
- Charts cannot be the only way to read a result; the comparison table is canonical. Provide a data table or accessible alternative for each chart.
- Keyboard: all controls, including portion add/remove and strategy tabs, are reachable. Focus order is left column then results.
- Respect `prefers-reduced-motion`.
- Currency fields accept `$`, commas and spaces, and announce as currency.
- Contrast: body text at least 4.5:1, large title text 3:1, focus rings visible.
- Language: `lang="en-NZ"`.
- Do not require hover to see a repayment or a refix date.

---

## 8. Shareable URL, CSV, and privacy

- Encode the full scenario in the query string or hash (hash is preferable so a shared link is not sent to a server as a query log). Compress with a compact JSON object then `base64url`. On load, if the hash is present and valid, restore state; if it is corrupt, show a toast and fall back to the example.
- The URL is the only persistence. `localStorage` may remember the last scenario on the same device, but a copied link must stand alone.
- CSV: one file, or two sheets-worth of sections: (a) summary comparison, (b) full schedule. Include the path name, horizon, frequency, and the disclaimer in a header comment line.
- No analytics that send loan amounts. No third-party pixels. No account.

---

## 9. Gaps vs competitors

Research checked on **Monday 7 December 2026 (NZDT)**. Pages were fetched; RateMate’s What-If behaviour was also read from its public JavaScript bundle.

### 9.1 What existing tools do well (the five to learn from)

1. **Clear weekly / fortnightly / monthly repayments, with a visible payoff and total interest.** KiwiSwitch, Sorted, MoneyHub, mortgagerepaymentcalculator.co.nz and the main banks all do this well. ANZ even prompts a stress test and “keep the old repayment if the rate drops”. Copy the clarity; do not bury the starting repayment.
2. **Split-loan structuring as separate table loans that add up.** Kiwibank’s repayments & structuring calculator compares up to three structures (and up to ten loans each) and highlights the lowest total interest. Sorted has a split function and tells you to work fixed and floating out separately. RateMate and KiwiSwitch also model 2–3 portions. Follow Kiwibank’s “structures side by side” idea, then run those structures through a rate path — which Kiwibank does not do (it assumes the selected rate never changes).
3. **Honest, dated advertised rates.** KiwiSwitch (updated 7 Dec 2026, 2:29am) and RateMate (updated 7 Dec 2026, 7:53am) show special vs standard, warn that specials usually need 20% equity, and warn that mixing the cheapest rate from each bank is not how a real split works. MortgageRepaymentCalculator.co.nz dates every rate. Do the same for the snapshot, and let the user type their own bank’s offer.
4. **Extra repayments, lump sums, and the “true fortnightly vs half the monthly” explanation.** MortgageRepaymentCalculator.co.nz is the clearest; MoneyHub and KiwiSwitch have extra-repayment sliders. Sorted’s slider shows time and interest falling as you pay more. Keep this, including the fortnightly aside in §5.1.
5. **Amortisation you can actually inspect, plus a published method.** interest.co.nz / Calculate.co.nz produces a full schedule and a ±0.5 pp “fluctuation exposure”. MortgageRepaymentCalculator.co.nz publishes formulas, rounding, and engine tests, and runs entirely in the browser with no sign-up. Match that standard of transparency.

### 9.2 What they lack (the five gaps this app fills)

| Gap | Evidence | RefixPath feature that fills it |
|-----|----------|--------------------------------|
| **1. No multi-refix rate *path*.** Tools assume the entered rate lasts for the whole remaining term, or they apply one shock at the *next* refix. | KiwiSwitch repayment calculator: “Assumes the rate stays the same for the whole loan term.” [Source](https://kiwiswitch.co.nz/free-tools/mortgage-repayment-calculator/). BNZ calculator assumption 4: “The interest rate remains the same for the term of your home loan. Note that in reality, interest rates are likely to change over time.” [Source](https://www.bnz.co.nz/personal-banking/home-loans/calculators/home-loan-calculator). Sorted methodology: “assumes that your repayments stay the same for the term of the mortgage.” [Source](https://sorted.org.nz/how-these-calculators-work/). MoneyHub (updated 18 Oct 2026): “A constant interest rate for the full loan term (in practice, most NZ home loans are fixed for one to five years and then re-fixed at the prevailing rate).” [Source](https://www.moneyhub.co.nz/mortgage-calculator.html). Kiwibank structuring calculator: “The interest rate selected remains the same for the relevant loan term.” [Source](https://www.kiwibank.co.nz/personal-banking/home-loans/calculators/repayment-calculator/). MortgageRepaymentCalculator.co.nz: “Calculators, including ours, assume a rate stays the same for the rest of the loan.” [Source](https://mortgagerepaymentcalculator.co.nz/fixed-vs-floating/). | Flat / Rising / Falling / Custom paths applied at **every** subsequent refix, period-by-period. |
| **2. “What if rates rise” is a single shock or a crude shortcut, not a strategy comparison under a path.** | RateMate’s What-If tab (confirmed in its public JS on 7 Dec 2026) has a card “Scenario: Rates Increase by 2%”: “If rates rise to (current + 2%) when you *next* refix”, then one new repayment from the annuity formula. Another RateMate snippet shows “If rates increased 20% at refix, payment would be approximately” `1.2 ×` the current payment — not a full resimulation. KiwiSwitch shows a one-line “If rates rise 2%” stress figure, and a break-even rate for a longer fix versus “1 year then refix” that “use[s] a simple average and ignore[s] compounding and fees.” [Source](https://kiwiswitch.co.nz/free-tools/fixed-vs-floating-calculator/). interest.co.nz / Calculate.co.nz’s “Potential Interest Rate Fluctuation Exposure” is ±0.5 pp applied as if it lasted the whole loan, not at staggered refix dates. [Source](https://www.calculate.co.nz/iframe-advanced-mortgage-calculator.php). | Side-by-side strategies, each fully resimulated on the same path. Show interest, **repayment range**, horizon balance and payoff — the range is the thing a one-shock card never shows. |
| **3. No repayment-over-time view for a split that rolls on different dates.** | Kiwibank, RateMate, KiwiSwitch and Sorted will add today’s portion repayments together. They do not chart how that total steps up or down as each portion refixes in different years under a rising or falling story. RateMate’s projections and “refix schedule” assume today’s curve unless you open the single next-refix shock. | Repayment-over-time chart and amortisation events at each portion’s refix. |
| **4. Sign-up, accounts, or a broker funnel to keep a scenario.** | RateMate’s calculator is free and claims no sign-up is required, but saving and restoring split scenarios uses a Google account / dashboard (changelog, December 2025–April 2026). [About](https://ratemate.co.nz/about), [changelog](https://ratemate.co.nz/changelog). Sorted: save requires a Sorted account. [Source](https://sorted.org.nz/how-these-calculators-work/). Squirrel, Opes, mortgages.co.nz and the bank calculators are free to run but wrap the result in “talk to an adviser / apply / get a callback” lead generation ([Squirrel](https://www.squirrel.co.nz/mortgages/interest-rates/mortgage-calculators), [Opes](https://www.opespartners.co.nz/mortgage/calculator), [mortgages.co.nz](https://mortgages.co.nz/mortgage-repayments-calculator/), [ASB](https://www.asb.co.nz/home-loans-mortgages/calculator-repayments.html), [ANZ](https://www.anz.co.nz/personal/home-loans-mortgages/calculators-tools/), [Westpac](https://www.westpac.co.nz/home-loans-mortgages/tools-resources/mortgage-repayment-calculator/)). | Hash-based shareable URL, CSV export, no account, no broker CTA. |
| **5. Overseas tools already do scheduled rate changes well, but not for NZ loans.** | Figura (Australia) is a day-by-day engine with dated rate changes, offsets, and a “keep repayment unless it falls below the minimum” option — excellent, but Australian conventions (redraw, leap-year 366, repayment-calculation variants). [Source](https://figura.com.au/calculators/repayments). mortgagecalculator.uk lets you schedule subsequent rate adjustments and a cap, then print an amortisation schedule, but it is a UK capital-and-interest / interest-only model with introductory SVR-style adjustments, not NZ splits, weekly/fortnightly true repayments, or 6-month–5-year refix terms. [Source](https://www.mortgagecalculator.uk/amortisation/). | Bring that “rates change on dates, repayment is recalculated” idea to NZ table loans, NZ frequencies, and NZ split/refix behaviour. |

**Close competitors to be honest about.** RateMate is the strongest NZ refix tool: live rates, splits, offset, extras, break-fee and cashback estimates, shareable reports, What-If shocks at the next refix. It is free, though save-to-cloud wants an account, and the refix tools are still labelled beta. MortgageRepaymentCalculator.co.nz is the strongest *transparent* repayment engine (client-side, dated rates, daily-interest option, published tests) and already has a three-part split builder plus a *single* “test a different rate for the next refix”. Neither runs a multi-year path across several strategies, and neither makes the repayment range under rising and falling stories the main comparison.

**Do not claim a gap that is not real.** Offset, break fees, cashback, live rate tables, and basic extra-repayment sliders are already done well elsewhere. They stay in “later”.

---

## 10. Default advertised rates (snapshot only)

Ship these as **editable defaults**, clearly labelled:

> Illustrative advertised owner-occupier rates as at 7 December 2026, not a live feed and not an offer. Special rates usually need at least 20% equity and other conditions. Always confirm with the lender. Type the rate your bank has actually quoted.

**Term rate card used by the example and as the app’s starting card.** This is a *single-lender-shaped* curve, not a mix of whichever bank is cheapest on each term (KiwiSwitch correctly warns that you usually cannot split across banks). Figures below are Westpac’s advertised rates as reported by KiwiSwitch on 7 December 2026, 2:29am NZDT, except 18-month and 4-year which KiwiSwitch’s summary table omitted and which are taken from RateMate’s table updated 7 December 2026, 7:53am NZDT (Westpac 18 months 5.19%, 4 years 5.55%). Westpac 1-year, 2-year, 3-year and 5-year were marked “standard” on KiwiSwitch (no special distinct from standard on those terms that day).

| Product | Default rate | Source |
|---------|--------------|--------|
| Floating | 6.39% | Westpac, [KiwiSwitch rates](https://kiwiswitch.co.nz/mortgages/) updated 7 Dec 2026, 2:29am |
| 6 months | 4.89% | Westpac standard, same source |
| 1 year | 4.99% | Westpac standard, same source |
| 18 months | 5.19% | Westpac, [RateMate rates](https://ratemate.co.nz/rates) updated 7 Dec 2026, 7:53am |
| 2 years | 5.35% | Westpac standard, KiwiSwitch 7 Dec 2026, 2:29am |
| 3 years | 5.49% | Westpac standard, same source |
| 4 years | 5.55% | Westpac, RateMate 7 Dec 2026, 7:53am |
| 5 years | 5.59% | Westpac standard, KiwiSwitch 7 Dec 2026, 2:29am |

For context only (do not mix these into one loan automatically), the lowest advertised specials the same day included 6 months 4.79% (several banks), 1 year 4.99% (all eight main banks on KiwiSwitch), 2 years 5.29% (SBS), 3 years 5.49% (Westpac), 5 years 5.59% (Westpac). Major-bank floating rates were 6.25%–6.39%, with Co-op Bank at 5.69%. ASB, BNZ and TSB rows on KiwiSwitch were last checked by hand on 27 November 2026.

ANZ’s own rates page did not expose the numeric table to an unattended fetch on 7 December 2026 (cells rendered as placeholders), so do not invent ANZ figures from that page. Prefer the dated KiwiSwitch / RateMate snapshots above, and the user’s typed rate.

---

## 11. NZ product notes (for copy and later features)

- **Table vs reducing:** a table loan has a level repayment; a reducing loan repays a fixed principal amount each period so the repayment falls as interest falls. Reducing loans are now rare (ASB lists its reducing loan as closed to new applications). MVP is table loans only.
- **Interest-only:** some loans or periods charge interest only; the payment then *does* vary with the number of days at banks like BNZ. Out of scope for MVP.
- **Extra-repayment caps on fixed portions (indicative, not enforced):** ANZ allows one lump sum a year of up to 5% of the current loan plus a first-each-year repayment increase of up to $250 a week. BNZ and Kiwibank generally allow up to 5% of the loan a year during a fixed term. ASB documents an increased regular-repayment allowance; lump sums may attract an early repayment adjustment. Floating, offset and revolving portions usually have no such cap. Always tell the user to check their own terms.
- **Offset and revolving credit:** interest is charged on the loan balance minus the offset (or on the drawn revolving balance). Out of scope for MVP.
- **Break fees:** typically only if you leave a fixed rate early, and often only if wholesale rates have fallen. Out of scope for MVP.
- **Refix timing:** borrowers are commonly advised to compare about 60 days before expiry (KiwiSwitch). At expiry you can usually lump-sum or switch banks without a fixed-rate break fee. If you do nothing, the portion often rolls to floating.

---

## 12. Test cases (worked examples)

The figures below were computed for this spec on 7 December 2026 with a period-rate engine that uses the §5.2 round-up rule. An implementation must match scheduled repayments **to the cent** and totals **within $0.01** (preferably exact). Put these in automated tests against the pure engine.

Convention: unless noted, interest method is period-rate (§5.3), repayments monthly, no extras, “recalculate at rate change”, do not recalc if the rate is unchanged.

### 12.1 CCCFA-style annuity check

$5,000 at 12% p.a., 24 monthly payments.

- Period rate \(r = 0.12 / 12 = 0.01\).
- Exact \(A = 235.367361…\)
- Scheduled repayment (round up, and half-up are the same here): **$235.37**
- This is the standard 24-month 12% example used with the Credit Contracts and Consumer Finance Regulations 2004 break-fee illustrations (regulations 9 and 11).
- Last repayment is slightly smaller: **$235.30**
- Total interest: **$648.81**

### 12.2 Headline 30-year table loan

$500,000 at 4.99% p.a., 30 years (360 months). 4.99% is the advertised 1-year rate shared by the main banks on 7 December 2026 (KiwiSwitch).

- Exact \(A = 2681.053159…\)
- Scheduled repayment: **$2,681.06**
- First month interest: \(500000 \times 0.0499 / 12 = 2079.1666…\) → principal $601.8933…
- Interest in year 1 (months 1–12): **$24,782.50**
- Balance after 12 payments: **$492,609.78**
- Total interest over 360 payments: **$465,175.92**
- Total repaid: **$965,175.92**
- Last repayment: **$2,675.38**
- Periods: **360** (pays off on schedule)

True fortnightly (26 p.a., 780 payments): scheduled **$1,236.82**, total interest **$464,705.19**.  
True weekly (52 p.a., 1560 payments): scheduled **$618.28**, total interest **$464,509.64**.

### 12.3 KiwiSwitch’s $600,000 example, checked

$600,000 at 4.99%, 30 years.

- Monthly exact $3,217.26379… → scheduled **$3,217.27** (KiwiSwitch published “about $3,217”).
- True fortnightly: **$1,484.18**
- True weekly: **$741.94**

### 12.4 Half-the-monthly paid fortnightly (educational, not the default)

Same loan as §12.2. Monthly scheduled $2,681.06, half = **$1,340.53** paid 26 times a year, period rate still 4.99%/26.

- Paid off in **657** fortnights = **25 years and 3 months** (657/26 = 25.269…).
- Total interest: **$379,692.97**
- Saving versus monthly $465,175.92: **$85,482.95**

This matches the well-known NZ “pay half the monthly every fortnight” effect. The app must *not* use this as the fortnightly default.

### 12.5 A single refix (rate rise after one year)

$550,000 remaining, 27 years left (324 months). Year 1 at 4.99%, then the 1-year portion refixes at **5.49%** for the remaining 26 years.

- Initial scheduled repayment: exact $3,093.44695… → **$3,093.45**
- Interest in the first 12 months: **$27,220.60**
- Balance after 12 months: **$540,099.20**
- New repayment at month 13: annuity on $540,099.20, 312 months, 5.49% → exact $3,254.31342… → **$3,254.32**
- Total interest over the full 27 years on this path: **$502,464.71**
- Contrast, all 27 years at a constant 5.49%: scheduled **$3,258.91**, total interest **$505,879.85**

### 12.6 Core product test — three strategies, three paths

Loan **$600,000**, **30 years**, monthly, no extras. Term card: 1-year **4.99%**, 2-year **5.35%**, 3-year **5.49%** (Westpac advertised rates as at 7 Dec 2026, see §10).

Strategies:

- **A:** all 1-year rolling, starting at 4.99%.
- **B:** all 3-year rolling, starting at 5.49%.
- **C:** $300,000 on 1-year at 4.99% + $300,000 on 3-year at 5.49% (each repayment rounded up separately, then added).

Paths: Flat; Rising +0.25 pp per year; Falling −0.25 pp per year. Horizon **5 years** (60 months). Rising/falling shift each product from its own base, clamped at 0%.

**Starting repayments (all paths, until the first rate change):**

- A: **$3,217.27**
- B: **$3,402.98**
- C: **$3,310.13**  (half of A + half of B, each half rounded as its own annuity: $1,608.64 + $1,701.49)

**Flat** (rates never move; repayment stays level):

| Strategy | 5-year interest | 5-year repayment range | Balance at 5 years | Full-term interest | Payoff |
|----------|-----------------|------------------------|--------------------|--------------------|--------|
| A all 1-year | $143,929.98 | $3,217.27–$3,217.27 | $550,893.78 | $558,214.44 | 30 years |
| B all 3-year | $158,868.21 | $3,402.98–$3,402.98 | $554,689.65 | $625,068.44 | 30 years |
| C 50/50 | $151,399.05 | $3,310.13–$3,310.13 | $552,791.37 | $591,640.53 | 30 years |

(A may show a one-cent scheduled wobble if you wrongly recalculate at each anniversary when the rate is unchanged — do not.)

**Rising +0.25 pp / year:**

A’s 1-year rate path: 4.99% → 5.24% (month 13) → 5.49% (25) → 5.74% (37) → 5.99% (49) → 6.24% (61)…  
A’s scheduled repayments: $3,217.27 → $3,307.32 → $3,396.31 → $3,484.15 → $3,570.73 (month 49).  
B holds 5.49% for 3 years, then refixes at 6.24% in month 37: repayment $3,402.98 → $3,670.16.

| Strategy | 5-year interest | 5-year repayment range | Balance at 5 years | Full-term interest |
|----------|-----------------|------------------------|--------------------|--------------------|
| A all 1-year | $158,436.60 | $3,217.27–$3,570.73 | $554,727.24 | $936,853.07 |
| B all 3-year | $167,476.04 | $3,402.98–$3,670.16 | $556,884.92 | $977,336.75 |
| C 50/50 | $162,956.28 | $3,310.13–$3,620.45 | $555,805.80 | $957,092.75 |

On this *gentle* rise, the 1-year strategy still has lower 5-year interest because it starts cheaper; its repayment range is wider. That is the point of the table (lowest interest vs lowest peak repayment can differ in other paths).

**Falling −0.25 pp / year:**

A’s rates: 4.99% → 4.74% → 4.49% → 4.24% → 3.99% by month 49. Repayments: $3,217.27 → $3,128.43 → $3,043.03 → $2,961.12 → $2,882.72.  
B refixes at month 37 to 4.74%: $3,402.98 → $3,145.49.

| Strategy | 5-year interest | 5-year repayment range | Balance at 5 years | Full-term interest |
|----------|-----------------|------------------------|--------------------|--------------------|
| A all 1-year | $129,500.54 | $2,882.72–$3,217.27 | $546,709.70 | $267,232.09 |
| B all 3-year | $150,282.03 | $3,145.49–$3,402.98 | $552,282.99 | $343,547.79 |
| C 50/50 | $139,891.25 | $3,014.11–$3,310.13 | $549,496.01 | $305,389.71 |

### 12.7 A path where the longer fix wins

Same loan and starting rates as §12.6. Path: **Rising +1.00 pp per year**. Horizon 5 years.

A (1-year) repayments: $3,217.27 (4.99%) → $3,584.44 (5.99%) → $3,960.42 (6.99%) → $4,343.34 (7.99%) → $4,731.56 (8.99% at month 49).  
B (3-year) holds 5.49% then refixes at 8.49% in month 37: $3,402.98 → $4,524.06.

| Strategy | 5-year interest | 5-year repayment range | Balance at 5 years |
|----------|-----------------|------------------------|--------------------|
| A all 1-year | $202,324.56 | $3,217.27–$4,731.56 | $564,280.20 |
| B all 3-year | $193,391.67 | $3,402.98–$4,524.06 | $562,306.95 |

Here B has both lower 5-year interest and a lower peak repayment. The engine and the UI must not assume “shorter is always cheaper”. (Full-term totals on a +1 pp/year path for 30 years are not meaningful as a forecast; still compute them, but the comparison cards should emphasise the horizon the user chose.)

**Custom path check** (same loan): 1-year rates 4.99%, then 6.50% (month 13), 7.00% (month 25), 7.00% (month 37), 6.50% (month 49), then 6.50% thereafter. 3-year holds 5.49% then refixes at 7.00% (month 37) and 6.50% (month 73).

- 1-year, 5-year interest **$185,533.84**, range $3,217.27–$3,968.94, balance **$560,883.40**
- 3-year, 5-year interest **$176,216.65**, range $3,402.98–$3,950.22, balance **$558,904.09**

### 12.8 Lump sum, regular extra, zero rate, keep-higher, floating steps

**Lump sum.** $500,000 at 4.99%, 30 years monthly. $20,000 lump applied on the month-13 payment, repayment kept at $2,681.06.

- Opening balance at month 13: **$492,609.78** (same as §12.2 after 12 months)
- Closing balance at month 13 after the lump: **$471,977.15**
- Paid off in **331** months
- Total interest: **$405,689.40**
- Interest saved versus §12.2: **$59,486.52**

**Extra $100 per month** on the same base loan, no lump:

- Paid off in **332** months (27 years 8 months)
- Total interest: **$422,710.95**
- Interest saved: **$42,464.97**

**Zero rate.** $120,000 at 0%, 24 months: scheduled **$5,000.00**, total interest **$0.00**, 24 payments.

**Keep the higher repayment after a cut.** $550,000, 27 years. First 12 months at 5.49% (scheduled **$3,258.91**). At month 13 the rate becomes 4.99%.

- If recalculated: new scheduled **$3,097.81**, 324 payments, total interest **$455,621.38**
- If the $3,258.91 repayment is kept: **295** payments, total interest **$409,212.62**, saving versus recalculating **$46,408.76**

**Floating steps every 6 months.** $50,000, 30 years monthly, starting at 6.29%, then 6.54% (month 7), 6.79% (month 13), 7.04% (month 19), repayment recalculated each time: **$309.17** → **$317.27** → **$325.38** → **$333.48**.

### 12.9 Daily-interest figures (for the disclaimer and a later toggle, not MVP tests)

On $500,000 at 4.99%, daily interest at ÷365 is **$68.356164…** ($68.36 to the cent). A 28-day month **$1,913.97**, a 30-day month **$2,050.68**, a 31-day month **$2,119.04**. The period-rate month (rate/12) is **$2,079.17**. These match the usual published illustrations. Do not use them in MVP assertions.

---

## 13. Disclaimer (required copy)

Show this near the comparison results and again in the page footer. Plain language, not legalese-as-wallpaper.

> **Not financial advice.** RefixPath NZ is a calculator for exploring numbers. It is not financial advice under the Financial Markets Conduct Act 2013, and it is not a quote or an offer of credit. It is not a Financial Advice Provider.
>
> Results are estimates. New Zealand banks usually calculate interest daily (typically `balance × rate ÷ 365`) and charge it monthly, and they may round differently, so a bank schedule can differ by a few dollars. Fees, low-equity margins, insurance and taxes are not included. Fixed portions often limit extra repayments; leaving a fixed rate early can trigger a break fee — this tool does not estimate those.
>
> The rate paths are stories you choose, not forecasts. Advertised rates shown as defaults were a snapshot dated 7 December 2026 and may already be out of date; type the rate your lender has quoted. Confirm every figure with your bank or a licensed financial adviser before you decide.

Also short-label charts and tables “Estimate only”.

---

## 14. Suggested implementation plan (one session)

1. Scaffold Vite + React + TypeScript. Reasonable, accessible layout, NZ English, no auth.
2. Write `src/engine/` first: types, `payment()`, `simulatePortion()`, `simulateStrategy()`, path helper, rounding. Port the tests in §12 as Vitest (or equivalent) cases and get them green before any polish.
3. Wire inputs → engine → comparison table + amortisation.
4. Charts (a lightweight library is fine; SVG is fine). Data table alternative for each chart.
5. URL hash state + CSV export + example scenario preloaded (§12.6 rising path is a good default view, with the path selector set to Rising 0.25 so the range is visible at first glance).
6. Disclaimer, snapshot rate caption, empty/error states, mobile stack, keyboard pass.
7. README: how to run locally (`npm install && npm run dev`), how to deploy to Cloudflare Pages on push to `main` (no preview deploys), and that there is no backend.

**Out of session:** Cloudflare project wiring, custom domain, wrangler config only if it is trivial. A static `npm run build` output in `dist` is enough.

**Do not:** fetch live rates, add a broker form, add offset/break-fee/interest-only, or invent OCR forecasts.

---

## 15. Sources checked (7 December 2026)

- [KiwiSwitch fixed vs floating calculator](https://kiwiswitch.co.nz/free-tools/fixed-vs-floating-calculator/)
- [KiwiSwitch repayment calculator](https://kiwiswitch.co.nz/free-tools/mortgage-repayment-calculator/)
- [KiwiSwitch rates table](https://kiwiswitch.co.nz/mortgages/) (updated 7 Dec 2026, 2:29am)
- [RateMate](https://ratemate.co.nz/), [About](https://ratemate.co.nz/about), [changelog](https://ratemate.co.nz/changelog), [rates](https://ratemate.co.nz/rates) (updated 7 Dec 2026, 7:53am), [refix calculator](https://ratemate.co.nz/calculator?mode=refix) (What-If “Rates Increase by 2% at next refix” confirmed in public JS)
- [Sorted mortgage calculator](https://sorted.org.nz/tools/mortgage-calculator/) and [How these calculators work](https://sorted.org.nz/how-these-calculators-work/)
- [Sorted / Retirement Commission announcement of the enhanced calculator](https://retirement.govt.nz/news/latest-news/new-sorted-mortgage-calculator-lets-new-zealanders-compare-interest-rate-scenarios-in-real-time)
- [ANZ calculators](https://www.anz.co.nz/personal/home-loans-mortgages/calculators-tools/), [ANZ rates page](https://www.anz.co.nz/personal/home-loans-mortgages/loan-types/rates/), [ANZ Home Loan Terms and Conditions, effective 3 July 2026](https://www.anz.co.nz/content/dam/anzconz/documents/rates-fees-agreements/home-loans/ANZ-home-loan-terms-conditions.pdf)
- [ASB repayment calculator](https://www.asb.co.nz/home-loans-mortgages/calculator-repayments.html)
- [BNZ repayment calculator](https://www.bnz.co.nz/personal-banking/home-loans/calculators/home-loan-calculator) (includes the constant-rate and “interest as if every month has the same number of days” assumptions)
- [Westpac repayment calculator](https://www.westpac.co.nz/home-loans-mortgages/tools-resources/mortgage-repayment-calculator/)
- [Kiwibank repayments & structuring calculator](https://www.kiwibank.co.nz/personal-banking/home-loans/calculators/repayment-calculator/)
- [interest.co.nz charting / full-function calculator](https://www.interest.co.nz/calculators/full-function-mortgage-calculator) and [Calculate.co.nz advanced mortgage calculator](https://www.calculate.co.nz/iframe-advanced-mortgage-calculator.php)
- [Squirrel mortgage calculators](https://www.squirrel.co.nz/mortgages/interest-rates/mortgage-calculators)
- [Opes Partners mortgage calculator](https://www.opespartners.co.nz/mortgage/calculator)
- [mortgages.co.nz repayment calculator](https://mortgages.co.nz/mortgage-repayments-calculator/)
- [MoneyHub mortgage calculator](https://www.moneyhub.co.nz/mortgage-calculator.html) (updated 18 October 2026)
- [MortgageRepaymentCalculator.co.nz](https://mortgagerepaymentcalculator.co.nz/), [methodology](https://mortgagerepaymentcalculator.co.nz/methodology/), [fixed vs floating](https://mortgagerepaymentcalculator.co.nz/fixed-vs-floating/), [how to refix](https://mortgagerepaymentcalculator.co.nz/guides/how-to-refix/)
- [Figura repayment calculator (AU)](https://figura.com.au/calculators/repayments)
- [mortgagecalculator.uk amortisation / scheduled rate changes (UK)](https://www.mortgagecalculator.uk/amortisation/)
- [Credit Contracts and Consumer Finance Regulations 2004, regs 9 and 11](https://www.legislation.govt.nz/regulation/public/2004/0240/latest/DLM277773.html)

Optimly’s UK overpayment calculator returned 403 to an unattended fetch and was not used.

---

*Spec written 7 December 2026, Pacific/Auckland (NZDT, UTC+13). Do not build features marked “later”. Do not treat rate-path stories as forecasts.*
