// WardWatch server — Node.js standard library only.
// Built-in http module + node:sqlite. No npm dependencies, nothing to install.
//
// Run:   node server.js [port] [db-path]
// Demo:  node server.js 8102
//        then open http://localhost:8102
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { WARDS, CATEGORIES, STATUSES } = require("./wards");
const store = require("./store");

const PORT = Number(process.argv[2] || process.env.PORT || 8102);
const DB_PATH = process.argv[3] || process.env.DB_PATH || path.join(__dirname, "wardwatch.db");
const PUBLIC_DIR = path.join(__dirname, "public");

const db = store.openDb(DB_PATH);
const seeded = store.seedDemo(db);
if (seeded > 0) console.log(`Seeded ${seeded} fictional demo reports.`);

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 200_000) { req.destroy(); reject(new Error("Body too large")); }
    });
    req.on("end", () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { reject(new Error("Invalid JSON body")); }
    });
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const pathname = url.pathname;

    // --- Static UI ---
    if (req.method === "GET" && (pathname === "/" || pathname === "/index.html")) {
      const html = fs.readFileSync(path.join(PUBLIC_DIR, "index.html"), "utf8");
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return res.end(html);
    }

    // --- API: wards & categories ---
    if (req.method === "GET" && pathname === "/api/wards") return sendJson(res, 200, WARDS);
    if (req.method === "GET" && pathname === "/api/categories") return sendJson(res, 200, CATEGORIES);
    if (req.method === "GET" && pathname === "/api/stats") return sendJson(res, 200, store.getStats(db));

    // --- API: list issues (optional ?ward=&category=&status= filters) ---
    if (req.method === "GET" && pathname === "/api/issues") {
      const filters = {};
      if (url.searchParams.get("ward")) filters.ward = url.searchParams.get("ward");
      if (url.searchParams.get("category")) filters.category = url.searchParams.get("category");
      if (url.searchParams.get("status")) filters.status = url.searchParams.get("status");
      return sendJson(res, 200, store.listIssues(db, filters));
    }

    // --- API: single issue / history ---
    const issueMatch = pathname.match(/^\/api\/issues\/(\d+)(\/(history|status))?$/);
    if (issueMatch) {
      const id = Number(issueMatch[1]);
      const sub = issueMatch[3];
      if (req.method === "GET" && !sub) {
        const issue = store.getIssue(db, id);
        return issue ? sendJson(res, 200, issue) : sendJson(res, 404, { error: "Issue not found." });
      }
      if (req.method === "GET" && sub === "history") {
        if (!store.getIssue(db, id)) return sendJson(res, 404, { error: "Issue not found." });
        return sendJson(res, 200, store.getHistory(db, id));
      }
      if (req.method === "PATCH" && sub === "status") {
        const body = await readBody(req);
        const result = store.updateStatus(db, id, body.status, body.note || "");
        if (result.error === "not-found") return sendJson(res, 404, { error: "Issue not found." });
        if (result.error === "bad-status") return sendJson(res, 400, { error: `Unknown status. Valid statuses: ${STATUSES.join(", ")}.` });
        if (result.error === "bad-transition") return sendJson(res, 400, { error: result.message });
        return sendJson(res, 200, result.issue);
      }
    }

    // --- API: file a new report ---
    if (req.method === "POST" && pathname === "/api/issues") {
      const body = await readBody(req);
      const errors = store.validateReport(body);
      if (errors.length) return sendJson(res, 400, { error: errors.join(" ") });
      try {
        const result = store.createIssue(db, body);
        return sendJson(res, 201, result);
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    return sendJson(res, 404, { error: "Not found." });
  } catch (err) {
    console.error(err);
    return sendJson(res, 500, { error: "Internal server error." });
  }
});

server.listen(PORT, () => {
  console.log(`WardWatch running at http://localhost:${PORT}`);
  console.log(`Wards covered: ${WARDS.length} (subset — see README). Database: ${DB_PATH}`);
});

module.exports = { server };
