# LinkedIn post: LoanShelf (02/50, the second project posted; repo folder 03)

**Posted:** 2026-12-02, https://www.linkedin.com/feed/update/urn:li:activity:7533895474312036352/
**Attach:** `loanshelf-demo-light.mp4` with `loanshelf-video-cover.png` (CoverLab Glow headline, 02/50) as the video thumbnail. Audience: Anyone.

---

🚀 Project 02/50: LoanShelf

Every university lab has the same problem: two students book the same camera for the same weekend, and whoever shows up second leaves empty-handed. LoanShelf is a booking system where that can't happen.

What it does
• Students pick their dates first, and every item shows how many units are free
• Book a camera, lens and tripod as one kit: all of it is reserved, or none of it
• Collect with a QR pickup pass; the lab manager checks condition and hands each item over
• Damaged returns go straight to repair, and every handover is kept in a history that can't be edited

Key engineering decision
The rule lives in the database, not the app. A PostgreSQL exclusion constraint rejects any two active bookings of the same unit with overlapping times. When two people press Book at the same moment, exactly one succeeds, and the other gets the next free window instead of an error. The video shows it live: Liam takes the last microphone a second before John books.

Built with Next.js, PostgreSQL and Prisma, with email and password sign-in using JWT in an HttpOnly cookie. Deployed on Vercel with Neon. Covered by unit and integration tests on a real Postgres (including a 10-way booking race), plus end-to-end tests in Chromium, WebKit and Firefox.

The first person to sign up runs the lab.

🔗 Live: https://loanshelf-danialwajahat.vercel.app
💻 Source code: https://github.com/danial-001/loanshelf

#BuildInPublic #SoftwareEngineering #PostgreSQL #NextJS #WebDevelopment
