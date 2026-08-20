# Why this maps to Elfina

This isn't a generic matching demo — every decision below is a direct
response to something Elfina states about its own product.

**"An intelligent therapist-matching algorithm... 40+ variables."**
`scoring.ts` is deliberately structured so the *rule count* (7 grouped
rules) and the *variable count* (40+ questionnaire fields) are
decoupled — each rule reads a multi-valued field (specialties,
availability slots, values), so the questionnaire can grow without
touching the scoring code. See the "extending" note at the bottom of
`scoring.ts`.

**"We only match when client-therapist fit is > 90%."**
The scoring function returns a single normalized 0-1 score built from
weights that sum to exactly 1.0, enforced at module load — a typo in
the weights fails loudly at startup instead of silently producing a
wrong "94% match" number in front of a client.

**"Only 10% of therapists make the cut."**
`therapists.screening_status` is a hard filter in `isEligible()` —
an unscreened or rejected therapist can never appear in a match result,
enforced in code, not just in the onboarding process.

**"100% transparent, explain what fits and what doesn't."**
`matches.explanation` is a stored, structured object
(`{factor, weight, contribution, detail}`), not a string generated
after the fact by a TEM. The transparency promise is served directly
from the database record.

**"We nudge you to not skip therapy."**
The outbox pattern (`match_requests` durable before publish) and the
stateless worker design are the same primitives you'd use to build a
reliable WhatsApp reminder job — idempotent, retryable, no
single-worker point of failure. Not built yet, but the foundation is.

## What the load test showed

Same burst (30 concurrent users, 20s) against 2 workers vs 8 workers,
100 therapists in the pool:

| Metric | 2 workers | 8 workers |
|---|---|---|
| Requests accepted | 3,660 | 1,655 |
| Match latency p50 | 29.8s | 12.9s |
| Match latency p95 | 44.8s | 16.3s |
| Time to fully drain backlog | 66s | 37s |

The honest finding: ingestion rate *dropped* with more workers, because
this test ran on a single shared-core machine — 8 worker processes
competed with the API for CPU. But once a request got in, 8 workers
cleared it almost 3x faster and kept the queue near zero instead of
growing unboundedly. The lesson: horizontal scaling only pays off up to
available compute — past that, the fix is more machines, not more
processes on one machine. That's the kind of judgment call this system
is designed to make visible, via the `/stats` endpoint and dashboard,
rather than hide.