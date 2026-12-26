// WardWatch storage — node:sqlite (built into Node 24), no dependencies.
// One table for issues, one for the status history that powers the
// public accountability timeline.
const { DatabaseSync } = require("node:sqlite");
const { routeIssue, STATUSES } = require("./wards");
const { findDuplicate } = require("./duplicates");

function openDb(path) {
  const db = new DatabaseSync(path);
  db.exec(`
    CREATE TABLE IF NOT EXISTS issues (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      ward TEXT NOT NULL,
      area TEXT NOT NULL,
      reporter_name TEXT NOT NULL DEFAULT 'Anonymous',
      status TEXT NOT NULL DEFAULT 'reported',
      department TEXT NOT NULL,
      routed_to TEXT NOT NULL,
      zone TEXT NOT NULL,
      corporation TEXT NOT NULL,
      duplicate_of INTEGER,
      duplicate_similarity REAL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS status_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      issue_id INTEGER NOT NULL REFERENCES issues(id),
      from_status TEXT,
      to_status TEXT NOT NULL,
      changed_at TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT ''
    );
  `);
  return db;
}

function rowToIssue(row) {
  if (!row) return null;
  return { ...row, duplicate_of: row.duplicate_of ?? null, duplicate_similarity: row.duplicate_similarity ?? null };
}

// Field length caps: a real report is a headline plus a short paragraph.
// Without caps, a single report could store up to the server's 200 KB body
// limit and make duplicate detection tokenise all of it on every create.
const MAX_TITLE_LEN = 120;
const MAX_DESCRIPTION_LEN = 2000;
const MAX_AREA_LEN = 120;

// Validate a report payload. Returns an array of error strings (empty = ok).
function validateReport(body) {
  const errors = [];
  if (!body || typeof body !== "object") return ["Request body must be a JSON object."];
  // Fields must be real strings: String({}) is "[object Object]", which
  // is long enough to pass the length checks and would be stored as the
  // report's title. Numbers and arrays are client bugs, not report text.
  if (typeof body.title !== "string" || body.title.trim().length < 5) errors.push("Title is required (at least 5 characters).");
  else if (body.title.trim().length > MAX_TITLE_LEN) errors.push(`Title must be at most ${MAX_TITLE_LEN} characters.`);
  if (typeof body.description !== "string" || body.description.trim().length < 10) errors.push("Description is required (at least 10 characters).");
  else if (body.description.trim().length > MAX_DESCRIPTION_LEN) errors.push(`Description must be at most ${MAX_DESCRIPTION_LEN} characters.`);
  if (typeof body.category !== "string" || !body.category.trim()) errors.push("Category is required.");
  if (typeof body.ward !== "string" || !body.ward.trim()) errors.push("Ward is required.");
  if (typeof body.area !== "string" || body.area.trim().length < 2) errors.push("Area / locality is required.");
  else if (body.area.trim().length > MAX_AREA_LEN) errors.push(`Area / locality must be at most ${MAX_AREA_LEN} characters.`);
  // Reporter name is optional (blank means Anonymous), but when given it
  // must be text: an object would otherwise be stored as "[object Object]".
  if (body.reporter_name !== undefined && body.reporter_name !== null && typeof body.reporter_name !== "string") {
    errors.push("Reporter name must be text.");
  }
  return errors;
}

function createIssue(db, body) {
  const route = routeIssue(body.ward, body.category);
  if (!route) throw new Error("Unknown ward or category — cannot route this report.");
  const now = new Date().toISOString();
  const existing = db.prepare("SELECT * FROM issues ORDER BY id ASC").all();
  const dup = findDuplicate(
    { ward: route.ward, category: route.category, title: body.title, description: body.description },
    existing
  );
  const result = db.prepare(`
    INSERT INTO issues
      (title, description, category, ward, area, reporter_name, status,
       department, routed_to, zone, corporation, duplicate_of, duplicate_similarity, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 'reported', ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    String(body.title).trim(),
    String(body.description).trim(),
    route.category,
    route.ward,
    String(body.area).trim(),
    // A name of only spaces is no name at all: fall back to Anonymous
    // instead of storing an empty reporter on the public board.
    (typeof body.reporter_name === "string" && body.reporter_name.trim()
      ? body.reporter_name.trim().slice(0, 80)
      : "Anonymous"),
    route.department,
    route.routedTo,
    route.zone,
    route.corporation,
    dup ? dup.duplicateOf : null,
    dup ? dup.similarity : null,
    now,
    now
  );
  const issue = getIssue(db, result.lastInsertRowid);
  db.prepare("INSERT INTO status_history (issue_id, from_status, to_status, changed_at, note) VALUES (?, NULL, 'reported', ?, 'Report filed and auto-routed.')").run(issue.id, now);
  return { issue, duplicate: dup };
}

function getIssue(db, id) {
  return rowToIssue(db.prepare("SELECT * FROM issues WHERE id = ?").get(id));
}

function listIssues(db, filters = {}) {
  const where = [];
  const params = [];
  // Filters arrive as raw query strings, so match the way routing does:
  // ignore letter case and stray spaces (" koramangala " still finds the
  // Koramangala reports) instead of silently returning an empty board.
  if (filters.ward) { where.push("ward = ? COLLATE NOCASE"); params.push(String(filters.ward).trim()); }
  if (filters.category) { where.push("category = ? COLLATE NOCASE"); params.push(String(filters.category).trim()); }
  if (filters.status) { where.push("status = ? COLLATE NOCASE"); params.push(String(filters.status).trim()); }
  const sql = `SELECT * FROM issues ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY id DESC`;
  return db.prepare(sql).all(...params).map(rowToIssue);
}

function getHistory(db, issueId) {
  return db.prepare("SELECT * FROM status_history WHERE issue_id = ? ORDER BY id ASC").all(issueId);
}

// Move an issue forward through the pipeline. Only forward moves are
// allowed (reported -> acknowledged -> in-progress -> resolved); jumping
// backwards or skipping a step is rejected so the public timeline stays honest.
function updateStatus(db, id, rawStatus, note = "") {
  const issue = getIssue(db, id);
  if (!issue) return { error: "not-found" };
  // Accept the status the way routing and filters accept ward/category:
  // ignore letter case and stray spaces, store the canonical spelling.
  const newStatus = typeof rawStatus === "string" ? rawStatus.trim().toLowerCase() : "";
  if (!STATUSES.includes(newStatus)) return { error: "bad-status" };
  const currentIdx = STATUSES.indexOf(issue.status);
  const nextIdx = STATUSES.indexOf(newStatus);
  if (nextIdx !== currentIdx + 1) {
    return { error: "bad-transition", message: `Cannot move from ${issue.status} to ${newStatus}. Next step is ${STATUSES[currentIdx + 1] || "none — already resolved"}.` };
  }
  const now = new Date().toISOString();
  db.prepare("UPDATE issues SET status = ?, updated_at = ? WHERE id = ?").run(newStatus, now, id);
  db.prepare("INSERT INTO status_history (issue_id, from_status, to_status, changed_at, note) VALUES (?, ?, ?, ?, ?)").run(id, issue.status, newStatus, now, String(note || "").slice(0, 200));
  return { issue: getIssue(db, id) };
}

function getStats(db) {
  const total = db.prepare("SELECT COUNT(*) AS n FROM issues").get().n;
  const byStatus = {};
  for (const r of db.prepare("SELECT status, COUNT(*) AS n FROM issues GROUP BY status").all()) byStatus[r.status] = r.n;
  const byCategory = {};
  for (const r of db.prepare("SELECT category, COUNT(*) AS n FROM issues GROUP BY category").all()) byCategory[r.category] = r.n;
  const byDepartment = {};
  for (const r of db.prepare("SELECT department, COUNT(*) AS n FROM issues GROUP BY department").all()) byDepartment[r.department] = r.n;
  const duplicates = db.prepare("SELECT COUNT(*) AS n FROM issues WHERE duplicate_of IS NOT NULL").get().n;
  const resolved = byStatus["resolved"] || 0;
  return { total, byStatus, byCategory, byDepartment, duplicatesFlagged: duplicates, resolved };
}

// Fictional demo data, clearly labelled, seeded only into an empty database.
const DEMO_ISSUES = [
  { title: "Deep pothole near the junction", description: "A deep pothole has opened up at the junction near the bus stop; two-wheelers are swerving into oncoming traffic to avoid it.", category: "pothole", ward: "Koramangala", area: "Koramangala 5th Block", reporter_name: "Demo Resident", status: "in-progress" },
  { title: "Garbage pile uncollected for a week", description: "Garbage has not been collected for a week behind the market; stray dogs are scattering waste across the lane.", category: "garbage", ward: "Shivajinagar", area: "Commercial Street", reporter_name: "Demo Resident", status: "acknowledged" },
  { title: "Streetlight out on the main road", description: "The streetlight outside the park gate has been out for three nights; the stretch is completely dark after 8 pm.", category: "streetlight", ward: "Malleshwaram", area: "Sampige Road", reporter_name: "Demo Resident", status: "reported" },
  { title: "Water leaking from the main pipe", description: "Clean water is leaking from a burst pipe near the corner and flooding the footpath all day.", category: "water-leak", ward: "Hebbal", area: "Bellary Road", reporter_name: "Demo Resident", status: "resolved" },
  { title: "Drain overflowing after rain", description: "The storm drain is blocked with silt and overflows onto the road every time it rains, even lightly.", category: "drainage", ward: "HSR Layout", area: "HSR Layout Sector 2", reporter_name: "Demo Resident", status: "acknowledged" },
];

function seedDemo(db) {
  const count = db.prepare("SELECT COUNT(*) AS n FROM issues").get().n;
  if (count > 0) return 0;
  for (const demo of DEMO_ISSUES) {
    const { issue } = createIssue(db, demo);
    // Walk the demo issue forward to its intended status so the board
    // shows every stage of the pipeline.
    const targetIdx = STATUSES.indexOf(demo.status);
    for (let i = 1; i <= targetIdx; i++) {
      updateStatus(db, issue.id, STATUSES[i], "Demo seed data — fictional.");
    }
  }
  return DEMO_ISSUES.length;
}

module.exports = { openDb, validateReport, createIssue, getIssue, listIssues, getHistory, updateStatus, getStats, seedDemo, DEMO_ISSUES };
