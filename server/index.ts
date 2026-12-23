import { createServer } from "node:http";
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { createGzip } from "node:zlib";
import { applyOp, migrateSupport, normalizeShared, seedShared, type Op, type Shared } from "../app/src/apply.ts";

type State = { rev: number; fresh: boolean; db: Shared; seen: string[] };

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "data");
const file = join(root, "db.json");
const dist = join(dirname(fileURLToPath(import.meta.url)), "..", "app", "dist");
const types: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

function load(): State {
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as State;
    if (!parsed.db?.users?.length) throw new Error("empty");
    parsed.db.messages ??= [];
    parsed.db.support = migrateSupport(parsed.db.support);
    parsed.seen ??= [];
    parsed.fresh = false;
    return parsed;
  } catch {
    return { rev: 0, fresh: true, db: seedShared(), seen: [] };
  }
}

const state = load();
const normalized = normalizeShared(state.db);
if (normalized !== state.db) {
  state.db = normalized;
  save();
} else {
  save();
}

function save() {
  mkdirSync(root, { recursive: true });
  writeFileSync(file, JSON.stringify(state));
}

function send(res: import("node:http").ServerResponse, code: number, body: unknown) {
  const raw = JSON.stringify(body);
  res.writeHead(code, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(raw);
}

function readBody(req: import("node:http").IncomingMessage) {
  return new Promise<string>((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk) => chunks.push(chunk as Buffer));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

const server = createServer(async (req, res) => {
  const url = req.url ?? "";
  if (req.method === "GET" && url.startsWith("/api/db")) {
    send(res, 200, { rev: state.rev, fresh: state.fresh, db: state.db });
    return;
  }
  if (req.method === "POST" && url.startsWith("/api/adopt")) {
    if (!state.fresh) {
      send(res, 200, { rev: state.rev, fresh: false, db: state.db });
      return;
    }
    const shared = JSON.parse(await readBody(req)) as Shared;
    if (!shared.users?.length) {
      send(res, 400, { error: "empty" });
      return;
    }
    shared.messages ??= [];
    state.db = shared;
    state.rev = 1;
    state.fresh = false;
    save();
    send(res, 200, { rev: state.rev, fresh: false, db: state.db });
    return;
  }
  if (req.method === "POST" && url.startsWith("/api/op")) {
    const op = JSON.parse(await readBody(req)) as Op;
    if (!op?.id || !op.type) {
      send(res, 400, { error: "op" });
      return;
    }
    if (!state.seen.includes(op.id)) {
      const next = applyOp(state.db, op);
      state.db = next;
      state.seen = [...state.seen, op.id].slice(-400);
      state.rev += 1;
      state.fresh = false;
      save();
    }
    send(res, 200, { rev: state.rev, fresh: false, db: state.db });
    return;
  }
  const pathname = decodeURIComponent(new URL(url, "http://local").pathname);
  const relative = normalize(pathname).replace(/^(\.\.[/\\])+/, "");
  let path = join(dist, relative);
  if (!path.startsWith(dist) || !existsSync(path) || statSync(path).isDirectory()) path = join(dist, "index.html");
  const type = types[extname(path)] ?? "application/octet-stream";
  const gzip = String(req.headers["accept-encoding"] ?? "").includes("gzip") && type.startsWith("text");
  res.writeHead(200, {
    "content-type": type,
    "cache-control": "no-cache",
    ...(gzip ? { "content-encoding": "gzip" } : {}),
  });
  const stream = createReadStream(path);
  if (gzip) stream.pipe(createGzip()).pipe(res);
  else stream.pipe(res);
});

server.listen(8787, "0.0.0.0");
