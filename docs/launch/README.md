# LoanShelf launch pack (v3)

| File                        | What it is                                                                                                                                                                                            |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `linkedin-post.md`          | The caption draft. Not posted.                                                                                                                                                                        |
| `loanshelf-demo-light.mp4`  | About 101 s, 1920×1080, 60 fps, H.264, silent. Captioned tour in the light theme.                                                                                                                     |
| `loanshelf-demo-dark.mp4`   | The same tour in the dark theme, about 104 s.                                                                                                                                                         |
| `loanshelf-video-cover.png` | 1920×1080 thumbnail made with CoverLab (project 01): the Glow headline template, labelled 02/50 (the second project posted). `@2x` is the 3200×1800 export. Other candidates are in `cover-options/`. |

The guide page with screenshots for each role: https://claude.ai/artifact/HdADCbqWXP3WhcYqmJiCrE (source in `docs/guide`).

## Tour, scene by scene

The people are sample accounts created through the real UI on a local production build: Isabel Moreno (lab manager), John Doe, Aisha Khan, Liam Chen and Sara Ahmed (borrowers).

| #   | Caption                                                                  | What happens                                                                                                                            |
| --- | ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| –   | LoanShelf: book lab equipment by the date, and never twice               | Browse, signed out                                                                                                                      |
| 1   | A student creates an account                                             | John Doe signs up                                                                                                                       |
| 2   | Every card answers for your dates: how many are free                     | Date range, Cameras filter, the three-day strip                                                                                         |
| 3   | Each item: its units, a 14-day calendar, what is in the bag              | Canon EOS 5D Mark II page                                                                                                               |
| 4   | Add a camera, a tripod and a microphone to one kit                       | Three items in the kit tray                                                                                                             |
| 5   | Meanwhile, Liam books the only Blue Yeti… / Postgres refuses the overlap | Liam books the Yeti in a second browser; John presses Book and gets the conflict dialog: nothing booked, next free window, alternatives |
| 6   | Book the rest and get a QR pickup pass                                   | Yeti removed, camera and tripod booked, pass with QR                                                                                    |
| 7   | At the counter: Isabel, the lab manager                                  | Sign out, Isabel signs in, the Today stats                                                                                              |
| 8   | Aisha arrives: check each item and hand it over                          | Two items handed over from today's agenda                                                                                               |
| 9   | Sara returns a flash with a cracked tube                                 | LS-0024 checked in as Damaged with a note; sent for repair                                                                              |
| 10  | Every step is in a history the database won't let anyone edit            | The unit's timeline                                                                                                                     |
| 11  | The first account runs the lab and can promote others                    | People page                                                                                                                             |
| –   | End card                                                                 | The exclusion constraint and the live URL                                                                                               |

## How it was made

`scripts/demo-video.mjs` resets a local production build, stages the background bookings in hidden browser contexts, then drives the real app with Playwright while recording Chrome's screencast. ffmpeg rebuilds exact timing at 60 fps. The cursor and captions are overlays.

```bash
npm run build && npm run start -- -p 3800
BASE_URL=http://localhost:3800 node scripts/demo-video.mjs light
BASE_URL=http://localhost:3800 node scripts/demo-video.mjs dark
node scripts/video-cover.mjs
```

Never point these scripts at the live site: they reset the database first.
