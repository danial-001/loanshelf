# ADR 005: QR codes encode plain links, and the in-app scanner is an enhancement

Date: 2026-12-01 · Status: Proposed

## Context

Labels are printed once and stuck on equipment for years. Whatever they encode must keep working.

## Decision

- Each QR encodes `${APP_URL}/s/${assetTag}`. Any phone camera opens it. `/s/[tag]` redirects managers to the item's desk panel and everyone else to the item page.
- The desk page has an in-app scanner. It uses the native BarcodeDetector where available and lazy-loads `@zxing/browser` otherwise. The camera starts only after a click, and only on /desk.
- Manual asset-tag entry is always visible. It is the keyboard and accessibility path, and it is also what the demo video and e2e tests use.

## Consequences

- If the app's domain changes, the labels need reprinting. That is documented, with a note that a custom domain should be set before printing labels for real use.
- There is no dependency on a scanning service. Camera behaviour is tested by hand on a phone. The automated tests cover the tag-entry path and the decoder with a fixture image.
