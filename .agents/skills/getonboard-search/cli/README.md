# getonboard-cli

Searches Get on Board (LATAM tech jobs) through its public API.
Zero runtime dependencies; `bun install` only pulls dev types.

```bash
bun install            # dev types for typecheck
bun run typecheck
bun run test           # unit tests + one live search
bun run src/cli.ts search -q "java" --format table
bun run src/cli.ts detail <id|url> --format plain
```

See `../SKILL.md` for flags and `../url-reference.md` for the endpoints.
