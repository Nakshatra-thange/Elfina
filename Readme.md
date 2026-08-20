# Elfina match engine

A scalable, explainable therapist-matching pipeline built to demonstrate
infra/system-design work against Elfina's actual product: 40+ variable
matching, >90% fit threshold, transparent match reasoning, and a
rigorously screened therapist pool.

## Architecture

Client intake, the live dashboard, and load tests all go through one
Express API, which writes to a Postgres outbox and publishes to a Redis
Streams queue. A pool of stateless workers consumes the queue, scores
candidates against a Redis-cached therapist pool, and writes results
back to Postgres — which the API reads for both request polling and
the live `/stats` dashboard.

Full reasoning for each choice (Postgres over a vector DB, Redis Streams
over Kafka, the outbox pattern, jsonb feature vectors) is in `ADR.md`.
Why each piece maps to Elfina specifically is in `WHY_ELFINA.md`.

## Running locally

Requires Postgres 14+ and Redis 6+.

```bash
npm install
cp .env.example .env      # edit DATABASE_URL / REDIS_URL if not using defaults
psql -U <user> -d <db> -f schema.sql
npm run seed               # small sample dataset
npm run build               # type-check
npm run start:api &
npm run start:worker &      # run multiple copies of this to scale
```

Try it:
```bash
curl -X POST http://localhost:3000/match-requests -H "Content-Type: application/json" \
  -d '{"clientId": "<id from seed output>"}'

curl http://localhost:3000/match-requests/<matchRequestId>
```

Open `http://localhost:3000/dashboard` to watch queue depth and latency live.

## Load testing

```bash
npm run seed:load                      # 100 therapists, 20 clients, writes client_ids.json
pip install locust
locust -f loadtest/locustfile.py --host http://localhost:3000 \
  --headless -u 30 -r 30 -t 20s
```

Real numbers from a 2-worker vs 8-worker run are in `WHY_ELFINA.md`.

## Deploying

- **API + workers**: Railway or Fly.io, one service for `npm run start:api`,
  a second (scalable) service for `npm run start:worker`. Both need
  `DATABASE_URL` and `REDIS_URL` env vars.
- **Postgres**: Neon (serverless Postgres, free tier).
- **Redis**: Upstash (serverless Redis with Streams support, free tier).
- Run `schema.sql` against the Neon database once, then `npm run seed`
  to have something to demo.