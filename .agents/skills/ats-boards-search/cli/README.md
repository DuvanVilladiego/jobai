# ats-boards-cli

Searches the public Greenhouse, Lever and Ashby job boards of the companies in
`../watchlist.json`. Zero runtime dependencies; `bun install` only pulls dev types.

```bash
bun install            # dev types for typecheck
bun run typecheck
bun run test           # unit tests + one live Lever search
bun run src/cli.ts search -q "java|backend" --format table
bun run src/cli.ts detail <id|url> --format plain
```

See `../SKILL.md` for flags and `../url-reference.md` for the endpoints.
