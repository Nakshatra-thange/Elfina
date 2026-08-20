import express from "express";
import { z } from "zod";
import { PORT } from "./config.js";
import { createMatchRequest, getMatchRequestResult, pool } from "./db.js";
import {
  ensureConsumerGroup,
  publishMatchRequestEvent,
  redis,
  STREAM_KEY,
  GROUP_NAME,
} from "./stream.js";

const app = express();
app.use(express.json());

const createMatchRequestSchema = z.object({
  clientId: z.string().uuid(),
});

app.post("/match-requests", async (req, res) => {
  const parsed = createMatchRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const { clientId } = parsed.data;
  try {
    const matchRequestId = await createMatchRequest(clientId);
    await publishMatchRequestEvent(matchRequestId, clientId);
    res.status(202).json({ matchRequestId, status: "pending" });
  } catch (err) {
    const code = typeof err === "object" && err !== null && "code" in err ? String(err.code) : "";
    if (code === "23503") {
      res.status(404).json({ error: `unknown clientId ${clientId}` });
      return;
    }
    console.error("failed to create match request:", err);
    res.status(500).json({ error: "failed to create match request" });
  }
});

app.get("/match-requests/:id", async (req, res) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  if (!id) {
    res.status(400).json({ error: "missing match request id" });
    return;
  }
  try {
    const result = await getMatchRequestResult(id);
    if (!result) {
      res.status(404).json({ error: "not found" });
      return;
    }
    res.json(result);
  } catch (err) {
    console.error("failed to load match request:", err);
    res.status(500).json({ error: "failed to load match request" });
  }
});

app.get("/health", (_req, res) => res.json({ ok: true }));

app.get("/stats", async (_req, res) => {
  const [queueDepthRes, throughputRes, latencyRes, consumers] = await Promise.all([
    pool.query(
      `select count(*)::int as n from match_requests where status in ('pending', 'processing')`
    ),
    pool.query(
      `select count(*)::int as n from match_requests where created_at > now() - interval '10 seconds'`
    ),
    pool.query(
      `select
         percentile_cont(0.5) within group (order by extract(epoch from processed_at - created_at)) as p50,
         percentile_cont(0.95) within group (order by extract(epoch from processed_at - created_at)) as p95,
         count(*)::int as n
       from match_requests
       where status = 'completed' and processed_at > now() - interval '60 seconds'`
    ),
    redis.xinfo("CONSUMERS", STREAM_KEY, GROUP_NAME).catch(() => []),
  ]);

  const consumerList = consumers as unknown as unknown[][];
  const activeWorkers = consumerList.filter((c) => {
    const idleIdx = c.indexOf("idle");
    const idleMs = idleIdx >= 0 ? Number(c[idleIdx + 1]) : Infinity;
    return idleMs < 10_000; // consumer read from the stream in the last 10s
  }).length;

  res.json({
    queueDepth: queueDepthRes.rows[0].n,
    requestsLast10s: throughputRes.rows[0].n,
    p50LatencyMs: latencyRes.rows[0].p50 ? Math.round(latencyRes.rows[0].p50 * 1000) : null,
    p95LatencyMs: latencyRes.rows[0].p95 ? Math.round(latencyRes.rows[0].p95 * 1000) : null,
    completedLast60s: latencyRes.rows[0].n,
    activeWorkers,
  });
});

app.get("/dashboard", (_req, res) => {
  res.type("html").send(DASHBOARD_HTML);
});

const DASHBOARD_HTML = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>Elfina match engine — live stats</title>
<style>
  body { font-family: system-ui, sans-serif; background: #111; color: #eee; padding: 32px; }
  h1 { font-size: 18px; font-weight: 500; color: #999; margin-bottom: 24px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 16px; max-width: 800px; }
  .card { background: #1b1b1b; border: 1px solid #2a2a2a; border-radius: 8px; padding: 20px; }
  .label { font-size: 12px; color: #888; text-transform: uppercase; letter-spacing: 0.05em; }
  .value { font-size: 32px; font-weight: 600; margin-top: 8px; }
  .value.warn { color: #f0a020; }
</style>
</head>
<body>
  <h1>Elfina match engine — live stats (polling every 1s)</h1>
  <div class="grid">
    <div class="card"><div class="label">Queue depth</div><div class="value" id="queueDepth">-</div></div>
    <div class="card"><div class="label">Requests / 10s</div><div class="value" id="throughput">-</div></div>
    <div class="card"><div class="label">p50 latency</div><div class="value" id="p50">-</div></div>
    <div class="card"><div class="label">p95 latency</div><div class="value" id="p95">-</div></div>
    <div class="card"><div class="label">Active workers</div><div class="value" id="workers">-</div></div>
    <div class="card"><div class="label">Completed / 60s</div><div class="value" id="completed">-</div></div>
  </div>
<script>
async function poll() {
  try {
    const r = await fetch('/stats');
    const s = await r.json();
    document.getElementById('queueDepth').textContent = s.queueDepth;
    document.getElementById('queueDepth').className = 'value' + (s.queueDepth > 50 ? ' warn' : '');
    document.getElementById('throughput').textContent = s.requestsLast10s;
    document.getElementById('p50').textContent = s.p50LatencyMs != null ? s.p50LatencyMs + ' ms' : '-';
    document.getElementById('p95').textContent = s.p95LatencyMs != null ? s.p95LatencyMs + ' ms' : '-';
    document.getElementById('workers').textContent = s.activeWorkers;
    document.getElementById('completed').textContent = s.completedLast60s;
  } catch (e) { console.error(e); }
}
setInterval(poll, 1000);
poll();
</script>
</body>
</html>`;

ensureConsumerGroup()
  .then(() => {
    app.listen(PORT, () => console.log(`API listening on :${PORT}`));
  })
  .catch((err) => {
    console.error("failed to start API:", err);
    process.exit(1);
  });