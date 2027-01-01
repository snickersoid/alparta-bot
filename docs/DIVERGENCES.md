# Divergences between bot.mjs and maxbot.mjs

`maxbot.mjs` started as a generated copy of `bot.mjs` with text patches applied on top, and the two drifted apart.
Run `tools/diff-copies.sh` to see the raw diff. This file lists what differs and where the shared core now handles it.

| Area | Telegram copy | MAX copy | Resolution |
| --- | --- | --- | --- |
| Messenger API | own `tg()` over the Bot API | `tg()` from `max_shim.mjs` | `lib/platform.mjs` adapter |
| Data files | `users.json`, `state.json`, `log.jsonl` | `*_max` variants | adapter `suffix` |
| File download URL | file API prefix + path | path is already a full URL | adapter `fileUrl()` |
| Visitor id sent to the consultant | `tg<id>` | `max<id>` | adapter `visitor` |
| "My consultant" section (master bot routing) | on | off | adapter feature `botmaster` |
| Daily owner summary at 20:00 MSK | on | off (the Telegram bot sends it) | adapter feature `dailySummary` |
| Voice hints in texts | present | removed (MAX does not deliver voice to bots) | adapter `adaptText()` |
| `/start n_` customer requests link | handled | handled | `lib/links.mjs` (both) |
| `/start l_` site login, `/start x_` extension login | handled | disabled (treated as plain `/start`) | `lib/links.mjs` platform list |
| `/start m_` MAX notifications link | missing | handled | `lib/links.mjs` (MAX only) |
| New-user notice text | names the Telegram bot | names the MAX bot | adapter `label` |
| Voice handler | newer: recognised text goes back through the normal message handler | older: answers the consultant only, no widget key header | newer behavior for both (`lib/consultant.mjs` `transcribe`) |
| Platform tag passed to demo modules | `tg` | `max` | adapter `channel` |

Everything else was identical. The MAX copy lagged behind the Telegram copy by the voice change, which is the main reason to merge them.
