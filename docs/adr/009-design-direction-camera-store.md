# ADR 009: Design direction: a camera store after hours

Date: 2026-12-02 · Status: Superseded by the v3 clean light design ([docs/03-design.md](../03-design.md))

## Context

The first UI (phase 5) was rejected by Danial: it read as generic AI-generated SaaS, with slogan headlines ("Equipment for your next idea."), monospace eyebrows, 01/02/03 steps, mint pills and thin-bordered dark cards. It repeated six photos across 24 items, and it did not show a first-time visitor how the loop works. A second draft ("gear room": ink, safety orange, monospace tags) was rejected for being too close to CoverLab, project 50.

## Options considered

1. **Restyle the existing screens.** Cheap, but it keeps the information architecture that hid the loop.
2. **Light, soft catalogue** (white page, pastel spotlights, highlighter yellow). Approved at first, then judged not bold enough.
3. **Dark camera store after hours** with product spotlights, one yellow signal colour, Red Hat Display/Text, date-first browsing, a kit tray, a conflict dialog, a desk agenda with a handover stepper, and a demo tour.

## Decision

Option 3. It was designed on the Claude Design canvas (https://claude.ai/artifact/UoLjL5DSYjwcSLqeLiZYfY) and is documented in `docs/03-design.md`. It is built on current product practice: calm screens with one primary action, a role-based home, progressive disclosure, and errors presented as choices.

## Consequences

- Product photos need consistent cut-outs on white. Thirteen real models were sourced from Wikimedia Commons with licences checked, then trimmed by a committed script.
- Yellow is used only as a fill behind dark text, or through `--signal-text`, so contrast holds in both themes.
- The UI needed the model/unit and kit data model (ADR 008); the two decisions were made together.
- Screens are server-rendered with a few client components (date popover, kit tray, scanner, dialogs); the kit lives in an HTTP-only cookie, so adding to it works without client state.
