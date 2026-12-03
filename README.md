# WardWatch — Bengaluru ward civic issue tracker

Report a pothole, garbage pile or dead streetlight by ward; it is auto-routed to the responsible department, and the whole city can watch it move from reported to resolved.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Node.js 24](https://img.shields.io/badge/Node.js-24-339933.svg)](https://nodejs.org/)
[![Tests: 15 passing](https://img.shields.io/badge/tests-15%20passing-brightgreen.svg)](#testing)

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
