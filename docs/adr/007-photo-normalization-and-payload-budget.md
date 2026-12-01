# ADR 007: Normalize uploads before storing them and keep a conservative request budget

Date: 2026-12-01 · Status: Accepted

## Context

The product accepts JPEG, PNG and WebP photos up to 5 MB. Vercel's default function request limit is 4.5 MB. The newer 20 MiB public beta requires an explicit opt-in and 4 GB performance memory; this build retains its fixed Hobby hosting decision and does not depend on that beta.

Sources verified on 2026-12-01: [function limits](https://vercel.com/docs/functions/limitations), [payload error reference](https://vercel.com/docs/errors/function_payload_too_large), [20 MiB beta announcement](https://vercel.com/changelog/vercel-functions-now-support-request-bodies-up-to-20mib).

## Decision

Enhanced browser forms reject source files over 5 MB. Files over 3 MiB are resized to at most 1600px and encoded as WebP before submission, leaving room for multipart overhead. A failed preparation clears the file and asks for a smaller image. Server Actions allow 6 MB locally, while the ordinary UI keeps hosted requests within the conservative budget.

The server independently validates size, MIME/magic bytes and successful decoding with a 40-million-pixel limit, normalizes to WebP and strips metadata. The PhotoStorage interface stores bytes under generated names. Local disk writes are served through a bounded filename route so new uploads work without rebuilding. Hosted production requires Blob configuration and fails fast without it.

Uploads happen before the item/return database transaction, as designed. A later transaction failure may leave an orphaned file/blob, and demo reset does not garbage-collect upload objects. No image contents or source filenames are logged.

## Consequences

Local storage, MIME spoofing, over-limit and undecodable files, normalization, storage failure and safe file serving have automated tests. Hosted Blob behavior and browser-side resizing remain unverified until browser access and deployment are available. This decision does not establish a public upload API or promise that an arbitrary raw 5 MB POST will pass the host's payload limit.
