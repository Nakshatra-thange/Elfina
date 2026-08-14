import express from "express";
import { z } from "zod";
import { PORT } from "./config.js";
import { createMatchRequest, getMatchRequestResult } from "./db.js";
import { publishMatchRequestEvent } from "./stream.js";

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
  const matchRequestId = await createMatchRequest(clientId);
  await publishMatchRequestEvent(matchRequestId, clientId);

  res.status(202).json({ matchRequestId, status: "pending" });
});

app.get("/match-requests/:id", async (req, res) => {
  const result = await getMatchRequestResult(req.params.id);
  if (!result) {
    res.status(404).json({ error: "not found" });
    return;
  }
  res.json(result);
});

app.get("/health", (_req, res) => res.json({ ok: true }));

app.listen(PORT, () => console.log(`API listening on :${PORT}`));