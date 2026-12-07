# RefixPath NZ: design direction

**Dial: ENERGY 1 / RHYTHM 2 / MOTION 1**

Reading this as: a New Zealand home-loan calculator for ordinary borrowers, in a calm utility style with a clear forest-green identity, dial ENERGY 1 / RHYTHM 2 / MOTION 1.

## Identity

- **Soul:** Practical NZ money tool. Quiet confidence, not fintech hype. Feels like a trustworthy worksheet, not a SaaS landing page.
- **Motif:** Deep forest green (`#0f4c3a`) as the brand signal; soft paper-mint page wash; terracotta (`#c45c26`) only for “peak repayment” highlights.
- **Why this colour:** NZ landscape / home association without purple-tech defaults. Green carries the brand; terracotta is the one deliberate accent for stress signals.
- **Why these fonts:** Fraunces for the product name and section titles (warm, owned voice). Outfit for UI (readable, modern, not Inter/system default).
- **Why Simple / Advanced:** Most people want a bank-style repayment first (Simple). Path/split comparison is opt-in (Advanced) so the product stays approachable.

## Atmosphere

- Soft radial washes on the page background mark “NZ paper desk” atmosphere and separate the app from flat sterile white. They are hierarchy (page vs surface), not decoration for its own sake.
- Three surface roles: (1) open worksheet for inputs, (2) forest-green answer plane for the Simple repayment, (3) elevated white sheet for Advanced comparison. Elevation means “read this”, not “every box is a card”.
- Brand mark (three stepped bars) signals rate paths / refix ladders without a logo illustration.

## Rhythm

- Simple mode: repayment answer plane first on phone; on wider screens the green result plane outweighs the quieter input worksheet.
- Advanced mode is timeline-first: one interactive rate path graph (years on X, rate % on Y) is the primary composition. Lump markers sit on a lower rail of the same chart. A totals dock under the graph shows horizon interest, full-term interest, total cost, and peak repayment for Your structure. Loan worksheet, strategies, comparison, and amortisation stay secondary below or beside the graph, not twin cards fighting the timeline.

## Motion

- Hover/active, chart draw, and light handle drag on the timeline only. No scroll-reveal theatre. Charts and the timeline respect `prefers-reduced-motion`.

## Timeline interactions

- Flat / rising / falling seed the curve as a chosen story, not a forecast.
- Adding or dragging a rate point snapshots the story into a custom path so edits stay editable events.
- Click-to-add arms a tool (rate change or lump), then a click on the chart places it. Selected markers open an inspector for edit or delete.

## Comparison highlights

- Inset colour bars on strategy cards mark real comparison outcomes (lowest horizon interest vs lowest peak repayment), never decorative stripes.
