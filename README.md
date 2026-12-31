# alparta-bot

Telegram and MAX bot of [ALPARTA](https://alparta.ru): finds analogs and OE numbers by part number, answers with an AI parts consultant, accepts part lists in Excel/CSV and returns a price/analog table. The bot UI is in Russian.

- Stack: Node.js (ES modules), `exceljs`
- The bot is a thin client of private ALPARTA APIs (`EXT_API`, `SITE_API`, `CHAT_URL`, `HANDOFF_API`); without them it will not answer part queries.

## Run

```
npm install
cp .env.example .env   # fill in
node bot.mjs           # Telegram
node maxbot.mjs        # MAX (same core, BOT_PLATFORM=max)
```

Both entry points are thin launchers around `core.mjs`; there is no second copy of the logic. `ecosystem.config.cjs` lists the pm2 processes.

## Architecture

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the adapter layout and [docs/DIVERGENCES.md](docs/DIVERGENCES.md) for the history of the merge.

## License

MIT License - see [LICENSE](LICENSE).
