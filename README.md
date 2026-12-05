# Mens Rea

A legal-procedural CRPG in the spirit of Disco Elysium. You're a struggling criminal defense
lawyer in Port Varrow, a rain-soaked harbor city with its own legal code. AI agents play your
clients, the witnesses, the prosecutor and the judge, and the skill voices in your head. Take a
case from intake through discovery, pretrial motions, plea bargaining, trial and verdict.

- Phone-first web game, TypeScript + Vite, no framework.
- Runs as a Claude artifact: characters are played by Claude on the player's own account
  (the artifact `sample` capability); saves sync through the artifact `db` capability.
- Outside Claude it runs in offline mode with placeholder characters.

```
npm install
npm run dev     # local, offline mode
npm test        # engine tests
npm run build   # dist/ is what gets published
```

See `CLAUDE.md` for the architecture brief and `docs/design.md` for the design snapshot.
