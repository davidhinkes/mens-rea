# Mens Rea

A legal-procedural CRPG in the spirit of Disco Elysium. You're a struggling criminal defense
lawyer in San Pedro and the Port of Los Angeles, working under real California law, simplified
for play: the Penal Code, the Evidence Code, CALCRIM jury instructions and landmark cases like
Miranda. AI agents play your clients, the witnesses, the prosecutor and the judge, and the skill
voices in your head. Take a case from intake through discovery, pretrial motions, plea
bargaining, trial and verdict.

- Phone-first web game, TypeScript + Vite, no framework.
- Two ways to run it:
  - **Self-hosted** (Docker): a small Go server serves the game, holds your Claude API key,
    proxies AI calls (Haiku for characters, Sonnet for scoring and case writing) and keeps
    saves on disk.
  - **As a Claude artifact**: Claude plays the characters on the player's own account and
    saves sync through the artifact database.
- With neither, it runs in offline mode with placeholder characters.

## Run it with Docker

```
cp .env.example .env        # add ANTHROPIC_API_KEY and an ACCESS_CODE
docker compose up -d --build
```

Open http://localhost:8080 and enter your access code. Saves live in the `mens-rea-data`
volume. To continue on another device, open "Play on another device" on the title screen
and copy your sync code.

Without compose:

```
docker build -t mens-rea .
docker run -d -p 8080:8080 -e ANTHROPIC_API_KEY=sk-ant-... -e ACCESS_CODE=pick-one \
  -v mens-rea-data:/data --name mens-rea mens-rea
```

Set `ACCESS_CODE` whenever the server is reachable by anyone else: every Claude call is
billed to your key. The server also caps calls per IP and per day (`DAILY_REQUEST_LIMIT`).
Put it behind HTTPS (Caddy, Cloudflare Tunnel, a reverse proxy) before exposing it.

## Develop

```
npm install
npm run dev     # local, offline mode
npm test        # engine and client tests
npm run build   # dist/ is what gets served or published
cd server && go test ./... && ANTHROPIC_API_KEY=... STATIC_DIR=../dist go run .
```

See `docs/design.md` for the design (the source of truth), `docs/lessons.md` for lessons learned and their guards, and `CLAUDE.md` for the brief Claude Code reads.
