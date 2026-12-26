# WardWatch — Bengaluru ward civic issue tracker

Report a pothole, garbage pile or dead streetlight by ward; it is auto-routed to the responsible department, and the whole city can watch it move from reported to resolved.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Node.js 24](https://img.shields.io/badge/Node.js-24-339933.svg)](https://nodejs.org/)
[![Tests: 21 passing](https://img.shields.io/badge/tests-21%20passing-brightgreen.svg)](#testing)

```
$ node server.js 8102
$ curl -s http://localhost:8102/api/stats
{"total":5,"byStatus":{"acknowledged":2,"in-progress":1,"reported":1,"resolved":1},
 "byCategory":{"drainage":1,"garbage":1,"pothole":1,"streetlight":1,"water-leak":1},
 "byDepartment":{"BWSSB — Water Supply":1,"Electrical / Street Lighting":1,
 "Roads & Infrastructure":1,"Solid Waste Management":1,"Storm Water Drains & UGD":1},
 "duplicatesFlagged":0,"resolved":1}
```

## What it is

Civic complaints in Bengaluru are filed by phone, app or social media, and residents rarely know which department or zonal office is responsible for their ward. Once filed, a complaint disappears — there is no public status trail, so the same pothole gets reported five times and nobody knows if anyone is working on it.

WardWatch fixes the routing and the visibility. A resident picks a category (pothole, garbage, streetlight, water leak, drainage), a ward and an area, and describes the issue. The system routes it to the responsible department using a ward-to-department mapping, and every issue stays visible on a public status board with its full history. A new report that closely matches an open one in the same ward and category is flagged as a possible duplicate, so residents check the existing report instead of filing again.

## Quick start

```bash
node server.js 8102        # or: node server.js [port] [db-path]
# open http://localhost:8102
```

Node.js 24. **No npm dependencies — nothing to install.** First run seeds 5 fictional demo reports (one per category, spread across the four statuses) so the board is not empty; seeding only happens on an empty database.

## Features

| Feature | What it does |
|---|---|
| Report an issue | Category, ward, area and description; no login, no map, no paid API |
| Auto-routing | Ward + category mapped to a department and zonal office |
| Public status board | Every issue visible with its status and timeline |
| Forward-only pipeline | Status moves reported → acknowledged → in progress → resolved, one step at a time |
| Duplicate detection | Word-overlap similarity (threshold 0.45) within the same ward and category |
| JSON API | Wards, categories, stats, issues and status updates |
| Input validation | Short or empty reports are rejected with a plain-language error |

## Example output

Verified live on 3 Dec 2026, on a temporary database:

- A pothole reported in Koramangala was routed to **Roads & Infrastructure — South Zone Office**.
- Filing the identical report a second time flagged it as a possible duplicate of the first, at similarity **1.0**.
- Skipping a step (reported → in-progress) was rejected with **HTTP 400**; walking the issue through acknowledged → in-progress → resolved worked, and `GET /api/issues?ward=Koramangala` then listed 3 issues.
- `GET /api/stats` on the seeded board showed 5 reports, one per category, with statuses acknowledged 2, in-progress 1, reported 1, resolved 1.

## Tech stack

| Layer | Technology | Why |
|---|---|---|
| Language | Node.js 24 | Built-in `http` and `node:sqlite` — no dependencies |
| Storage | SQLite | Issues, status history and seed data in one local file |
| Frontend | Plain HTML + JS | Report form and status board, no framework |
| Duplicate check | Token-based Jaccard similarity | Plain word overlap, no ML |

## Project structure

```
wardwatch/
├── package.json         # npm scripts (start/test) + Node engine; no dependencies
├── server.js            # HTTP server + JSON API (Node stdlib only)
├── store.js             # SQLite storage, validation, status pipeline, demo seed
├── wards.js             # Ward-to-department routing table (18 wards)
├── duplicates.js        # Word-overlap duplicate detection
├── public/index.html    # Report form + public status board (no framework)
└── tests/
    └── wardwatch.test.js
```

## API

| Method | Endpoint | What it does |
|---|---|---|
| `GET` | `/api/wards` | The 18 mapped wards, with zone, corporation and areas |
| `GET` | `/api/categories` | The 5 issue categories |
| `GET` | `/api/stats` | Totals by status, category and department; duplicates flagged |
| `GET` | `/api/issues?ward=&category=&status=` | List issues, optionally filtered |
| `POST` | `/api/issues` | File a report; returns the issue plus a `duplicate` match, if any |
| `PATCH` | `/api/issues/:id/status` | Move one step forward (optional `note`) |

## Testing

```bash
npm test
# same thing, without npm:
node --test tests/wardwatch.test.js
```

21 tests, all passing (0 fail), verified 26 Dec 2026 — routing (including case/space-insensitive ward and category matching), duplicate detection, store creation and duplicate flags, the status pipeline and validation (including title/description/area length caps), filters (including case/space-insensitive filter matching), stats, seeding, pipeline order, case/space-insensitive status updates, non-string report fields being rejected instead of stored as "[object Object]", and a blank reporter name being stored as Anonymous.

## Limits

- **Ward mapping covers 18 real BBMP wards only, not all 198.** Ward names are real public BBMP ward names, but the mapping is a demo routing table, not an official directory. Bengaluru's civic structure changed in September 2025, when BBMP was replaced by the Greater Bengaluru Authority (five city corporations); the ward numbers used here come from the older BBMP list.
- **No real BBMP/GBA integration.** Reports stay in the local SQLite database (`wardwatch.db`, created on first run). Nothing is sent to any government system, and no real complaint is ever filed.
- **Demo data is fictional.** The 5 seeded reports are invented examples to show the board working.
- **Duplicate detection is simple text overlap**, not AI: it can miss differently-worded duplicates and can flag genuinely similar but distinct issues. It is a hint, not a verdict.
- **No authentication or moderation.** Anyone can file a report or advance a status from the board — deliberate for a demo, and it would need roles and abuse controls before real use.
- **No maps.** Ward and area are dropdowns only, by design (no paid map API).
- **Runs locally only.** Not deployed anywhere.

## Contributing

Personal project by Vinod Guruswamy. Issues and suggestions are welcome.

## License

MIT — see [LICENSE](LICENSE).
