# The Guandan platform

People and AI players play Guandan (掼蛋) online, four to a table, in two teams.

- `docs/roadmap.md`: the three groups of work and what each adds.
- `docs/spec.md`: what the product does, the rules, and the fixed interfaces.
- `docs/goal.md`: the current goal, the non-goals and the test bars.
- `docs/phases.md`: a suggested route through the work.
- `docs/decisions.md`: the decisions made while building, and why.

## Run locally

Use Node 22 or later, pnpm, and a PostgreSQL 16 database. The database user needs permission to create tables and indexes. The server creates its schema on startup.

```sh
export DATABASE_URL=postgresql://postgres@127.0.0.1:5432/guandan
pnpm install
pnpm build
PORT=3000 pnpm start
```

Open http://localhost:3000 and sign up. Set `EMAIL_PROVIDER=smtp`, `SMTP_URL`, and `EMAIL_FROM` to enable confirmation, password reset, and invitation emails. For invitation links behind an HTTPS proxy, set `PUBLIC_ORIGIN` to the public origin. Turnstile uses `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`. For Anthropic seats set `AI_MODEL` and `ANTHROPIC_API_KEY`.

## Run the tests

Point `DATABASE_URL` at a separate PostgreSQL 16 test database. Tests create accounts, start tables, and exercise recovery of saved games. Run with the external email and Turnstile providers unset and `AI_MODEL=fake`.

```sh
pnpm exec playwright install chromium
pnpm test:all
```

The suite writes its line coverage to `coverage/coverage-summary.json`.

## Run several copies

Run `docker compose up` and open `http://localhost:8080`. For a cloud installation, follow [the deployment guide](DEPLOY.md).

With the local Postgres and build from above, `PORT=8080 pnpm start:cluster` runs the proxy on port 8080 and two game copies on ports 8081 and 8082.
