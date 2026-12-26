// WardWatch tests — run with:  node --test tests/wardwatch.test.js
// (Node 24: `node --test tests/` fails, so pass the file path explicitly.)
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { routeIssue, findWard, WARDS, STATUSES } = require("../wards");
const { findDuplicate, textSimilarity } = require("../duplicates");
const store = require("../store");

function freshDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wardwatch-test-"));
  return store.openDb(path.join(dir, "test.db"));
}

// --- Routing ---

test("routing: a pothole in Koramangala goes to Roads & Infrastructure, South Zone", () => {
  const r = routeIssue("Koramangala", "pothole");
  assert.equal(r.department, "Roads & Infrastructure");
  assert.equal(r.zone, "South");
  assert.match(r.routedTo, /South Zone Office/);
});

test("routing: garbage in Shivajinagar goes to Solid Waste Management, East Zone", () => {
  const r = routeIssue("Shivajinagar", "garbage");
  assert.equal(r.department, "Solid Waste Management");
  assert.equal(r.zone, "East");
});

test("routing: water leak goes to BWSSB, streetlight to Electrical, drainage to Storm Water Drains", () => {
  assert.equal(routeIssue("Hebbal", "water-leak").department, "BWSSB — Water Supply");
  assert.equal(routeIssue("Malleshwaram", "streetlight").department, "Electrical / Street Lighting");
  assert.equal(routeIssue("HSR Layout", "drainage").department, "Storm Water Drains & UGD");
});

test("routing: unknown ward or category returns null", () => {
  assert.equal(routeIssue("Not A Ward", "pothole"), null);
  assert.equal(routeIssue("Koramangala", "meteor-strike"), null);
});

test("ward table: covers 18 real Bengaluru wards, each with areas", () => {
  assert.equal(WARDS.length, 18);
  for (const w of WARDS) {
    assert.ok(w.name.length > 2, w.name);
    assert.ok(Array.isArray(w.areas) && w.areas.length >= 3, w.name);
    assert.ok(w.zone && w.corporation);
  }
  assert.ok(findWard("Shivajinagar"));
  assert.equal(findWard("shivaJINAGAR").name, "Shivajinagar");
});

// --- Duplicate detection ---

test("duplicates: same ward + category + similar text is flagged", () => {
  const existing = [
    { id: 1, ward: "Koramangala", category: "pothole", title: "Deep pothole near junction", description: "A deep pothole opened at the junction near the bus stop", status: "reported" },
  ];
  const dup = findDuplicate(
    { ward: "Koramangala", category: "pothole", title: "Deep pothole near the bus stop", description: "Big deep pothole at the junction, two-wheelers swerving" },
    existing
  );
  assert.ok(dup);
  assert.equal(dup.duplicateOf, 1);
  assert.ok(dup.similarity >= 0.45);
});

test("duplicates: different ward or different category is not flagged", () => {
  const existing = [
    { id: 1, ward: "Koramangala", category: "pothole", title: "Deep pothole near junction", description: "A deep pothole opened at the junction near the bus stop", status: "reported" },
  ];
  assert.equal(findDuplicate({ ward: "HSR Layout", category: "pothole", title: "Deep pothole near junction", description: "A deep pothole opened at the junction near the bus stop" }, existing), null);
  assert.equal(findDuplicate({ ward: "Koramangala", category: "garbage", title: "Deep pothole near junction", description: "A deep pothole opened at the junction near the bus stop" }, existing), null);
});

test("duplicates: unrelated text in the same ward and category is not flagged", () => {
  const existing = [
    { id: 1, ward: "Koramangala", category: "pothole", title: "Deep pothole near junction", description: "A deep pothole opened at the junction near the bus stop", status: "reported" },
  ];
  const score = textSimilarity(
    { title: "Cracked footpath tiles", description: "Footpath tiles are cracked outside the school gate" },
    existing[0]
  );
  assert.ok(score < 0.45, `expected low similarity, got ${score}`);
});

// --- Store: create, list, status pipeline ---

test("store: creating a report routes it and stores it as 'reported'", () => {
  const db = freshDb();
  const { issue, duplicate } = store.createIssue(db, {
    title: "Pothole near the park gate",
    description: "A large pothole has formed near the park gate on the main road.",
    category: "pothole",
    ward: "Jayanagar",
    area: "Jayanagar 4th Block",
    reporter_name: "Tester",
  });
  assert.equal(issue.status, "reported");
  assert.equal(issue.department, "Roads & Infrastructure");
  assert.match(issue.routed_to, /South Zone Office/);
  assert.equal(duplicate, null);
  assert.equal(store.listIssues(db).length, 1);
});

test("store: a near-identical second report is flagged as a duplicate on create", () => {
  const db = freshDb();
  const first = store.createIssue(db, {
    title: "Garbage pile behind market",
    description: "Garbage has not been collected for days behind the market and dogs scatter it.",
    category: "garbage", ward: "Shivajinagar", area: "Commercial Street",
  }).issue;
  const second = store.createIssue(db, {
    title: "Garbage pile behind the market",
    description: "Garbage not collected for days behind the market, dogs scatter the waste everywhere.",
    category: "garbage", ward: "Shivajinagar", area: "Commercial Street",
  });
  assert.equal(second.issue.duplicate_of, first.id);
  assert.ok(second.issue.duplicate_similarity >= 0.45);
});

test("store: status moves forward one step at a time and rejects skips and backwards moves", () => {
  const db = freshDb();
  const { issue } = store.createIssue(db, {
    title: "Streetlight out on main road",
    description: "The streetlight outside the park has been out for three nights.",
    category: "streetlight", ward: "Malleshwaram", area: "Sampige Road",
  });
  // Skip a step: reported -> in-progress must fail.
  assert.equal(store.updateStatus(db, issue.id, "in-progress").error, "bad-transition");
  // Correct step works.
  const ok = store.updateStatus(db, issue.id, "acknowledged", "Seen by zonal office.");
  assert.equal(ok.issue.status, "acknowledged");
  // Backwards move fails.
  assert.equal(store.updateStatus(db, issue.id, "reported").error, "bad-transition");
  // Unknown status fails.
  assert.equal(store.updateStatus(db, issue.id, "fixed").error, "bad-status");
  // Missing issue fails.
  assert.equal(store.updateStatus(db, 9999, "acknowledged").error, "not-found");
  // History records both transitions.
  const history = store.getHistory(db, issue.id);
  assert.equal(history.length, 2);
  assert.equal(history[1].to_status, "acknowledged");
});

test("store: validation rejects short/empty reports", () => {
  assert.ok(store.validateReport({}).length >= 4);
  assert.ok(store.validateReport({ title: "Hi", description: "short", category: "pothole", ward: "Koramangala", area: "X" }).length > 0);
  assert.equal(store.validateReport({ title: "Pothole on the main road", description: "A deep pothole has opened near the junction.", category: "pothole", ward: "Koramangala", area: "Koramangala 5th Block" }).length, 0);
});

test("store: filters and stats work", () => {
  const db = freshDb();
  store.seedDemo(db);
  assert.equal(store.listIssues(db).length, 5);
  assert.equal(store.listIssues(db, { ward: "Koramangala" }).length, 1);
  assert.equal(store.listIssues(db, { category: "garbage" }).length, 1);
  assert.equal(store.listIssues(db, { status: "acknowledged" }).length, 2);
  const stats = store.getStats(db);
  assert.equal(stats.total, 5);
  assert.equal(stats.resolved, 1);
  assert.equal(stats.byStatus["in-progress"], 1);
});

test("store: demo seed is idempotent and only seeds an empty database", () => {
  const db = freshDb();
  assert.equal(store.seedDemo(db), 5);
  assert.equal(store.seedDemo(db), 0);
  assert.equal(store.listIssues(db).length, 5);
});

test("store: validation rejects over-long title, description and area", () => {
  const base = { title: "Pothole on the main road", description: "A deep pothole has opened near the junction.", category: "pothole", ward: "Koramangala", area: "Koramangala 5th Block" };
  assert.ok(store.validateReport({ ...base, title: "x".repeat(121) }).some((e) => /Title must be at most 120/.test(e)));
  assert.ok(store.validateReport({ ...base, description: "y".repeat(2001) }).some((e) => /Description must be at most 2000/.test(e)));
  assert.ok(store.validateReport({ ...base, area: "z".repeat(121) }).some((e) => /Area \/ locality must be at most 120/.test(e)));
  // Exactly at each cap is still a valid report.
  assert.equal(store.validateReport({ ...base, title: "x".repeat(120), description: "y".repeat(2000), area: "z".repeat(120) }).length, 0);
});

test("status pipeline order is reported -> acknowledged -> in-progress -> resolved", () => {
  assert.deepEqual(STATUSES, ["reported", "acknowledged", "in-progress", "resolved"]);
});

test("store: filters ignore letter case and stray spaces", () => {
  const db = freshDb();
  store.seedDemo(db);
  assert.equal(store.listIssues(db, { ward: " koramangala " }).length, 1);
  assert.equal(store.listIssues(db, { category: "GARBAGE" }).length, 1);
  assert.equal(store.listIssues(db, { status: " Acknowledged" }).length, 2);
  assert.equal(store.listIssues(db, { ward: "koramangala", category: "POTHOLE" }).length, 1);
});

test("routing: ward and category ignore letter case and stray spaces", () => {
  const r = routeIssue("  koramangala ", " POTHOLE ");
  assert.equal(r.ward, "Koramangala");
  assert.equal(r.category, "pothole");
  assert.equal(r.department, "Roads & Infrastructure");
  assert.equal(findWard("  Shivajinagar").name, "Shivajinagar");
  // A report filed with padded/upper-case values is stored canonically,
  // so filters and duplicate detection still match it.
  const db = freshDb();
  const { issue } = store.createIssue(db, {
    title: "Pothole near the park gate",
    description: "A large pothole has formed near the park gate on the main road.",
    category: "POTHOLE", ward: " jayanagar ", area: "Jayanagar 4th Block",
  });
  assert.equal(issue.ward, "Jayanagar");
  assert.equal(issue.category, "pothole");
  assert.equal(store.listIssues(db, { category: "pothole" }).length, 1);
});

test("store: status updates ignore letter case and stray spaces", () => {
  const db = freshDb();
  const { issue } = store.createIssue(db, {
    title: "Pothole near the park gate",
    description: "A large pothole has formed near the park gate on the main road.",
    category: "pothole", ward: "Koramangala", area: "Koramangala 5th Block",
  });
  // Same tolerance routing and filters already give ward/category; the
  // canonical spelling is what gets stored and written to history.
  const ok = store.updateStatus(db, issue.id, "  Acknowledged ", "Seen by zonal office.");
  assert.equal(ok.issue.status, "acknowledged");
  const history = store.getHistory(db, issue.id);
  assert.equal(history[history.length - 1].to_status, "acknowledged");
  // A non-string status is still a bad status, never stringified.
  assert.equal(store.updateStatus(db, issue.id, { status: "in-progress" }).error, "bad-status");
});

test("validation: non-string report fields are rejected, never stored as [object Object]", () => {
  const base = {
    title: "Pothole on the main road",
    description: "A deep pothole has opened near the junction.",
    category: "pothole", ward: "Koramangala", area: "Koramangala 5th Block",
  };
  // String({}) is "[object Object]" — long enough to pass the old length
  // checks, so it would have been stored as the report's title.
  assert.ok(store.validateReport({ ...base, title: {} }).some((e) => /Title is required/.test(e)));
  assert.ok(store.validateReport({ ...base, description: ["deep", "pothole"] }).some((e) => /Description is required/.test(e)));
  assert.ok(store.validateReport({ ...base, area: 560095 }).some((e) => /Area \/ locality is required/.test(e)));
  assert.ok(store.validateReport({ ...base, category: {} }).some((e) => /Category is required/.test(e)));
  assert.ok(store.validateReport({ ...base, ward: ["Koramangala"] }).some((e) => /Ward is required/.test(e)));
  assert.equal(store.validateReport(base).length, 0);
});

test("reporter name: non-string rejected, blank stored as Anonymous", () => {
  const base = {
    title: "Pothole on the main road",
    description: "A deep pothole has opened near the junction.",
    category: "pothole", ward: "Koramangala", area: "Koramangala 5th Block",
  };
  assert.ok(store.validateReport({ ...base, reporter_name: {} })
    .some((e) => /Reporter name must be text/.test(e)));
  assert.equal(store.validateReport({ ...base, reporter_name: "  Asha  " }).length, 0);
  const db = freshDb();
  // Only spaces: no name was given, so the board shows Anonymous,
  // not an empty reporter.
  const blank = store.createIssue(db, { ...base, reporter_name: "   " });
  assert.equal(blank.issue.reporter_name, "Anonymous");
  const named = store.createIssue(db, {
    ...base,
    title: "Broken streetlight on the corner",
    description: "The streetlight on the corner has been out for three nights.",
    category: "streetlight", reporter_name: "  Asha  ",
  });
  assert.equal(named.issue.reporter_name, "Asha");
});
