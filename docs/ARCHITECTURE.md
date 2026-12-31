# Bot architecture

One bot core serves two messengers. The messenger specific parts live behind a small adapter.

```
bot.mjs      Telegram entry point  -> BOT_PLATFORM=telegram, imports core.mjs
maxbot.mjs   MAX entry point       -> BOT_PLATFORM=max, imports core.mjs
core.mjs     update loop, users and limits, part cards, list checks, daily summary
lib/
  platform.mjs    adapters: API function, data file suffix, file URLs, feature switches, text adaptation
  router.mjs      pure routing helpers: deep links, fixed commands, message kinds
  links.mjs       table driven deep-link handlers ("/start <prefix>_<code>")
  consultant.mjs  AI consultant client: history, HTML rendering, speech to text
max_shim.mjs      translates Telegram-shaped calls into MAX API calls
```

## Adapters

`createPlatform(name, env, log)` returns an object with:

- `id`, `visitor`, `channel`: names used in links, visitor ids and demo modules;
- `tg(method, body)`: the API function, Telegram-shaped for both messengers;
- `suffix`: appended to the data file names so the two bots never share state;
- `fileUrl(path)`: how to download a file the user sent;
- `features`: `botmaster` (master-bot routing) and `dailySummary` (owner report);
- `adaptText(text)`: last-mile text changes (MAX drops voice hints).

Add a messenger by adding an adapter object and a launcher that sets `BOT_PLATFORM`.

## Deep links

`lib/router.mjs` parses `/start n_`, `l_`, `x_` and `m_` codes. `lib/links.mjs` holds one table entry per link
with the platforms that accept it, the site endpoint, the request body and the answers. Links a platform does not accept
are ignored there and the message continues as a normal `/start`.

## Tests

`npm test` runs `node --test`. The tests use fake HTTP functions and need no network or tokens.

## Run

```
BOT_PLATFORM=telegram node core.mjs   # same as: node bot.mjs
BOT_PLATFORM=max node core.mjs        # same as: node maxbot.mjs
```

`ecosystem.config.cjs` lists both processes for pm2.
