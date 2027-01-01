#!/bin/bash
# Show how maxbot.mjs differs from bot.mjs (normalizes line endings first).
# Usage: tools/diff-copies.sh [bot.mjs] [maxbot.mjs]
A="${1:-bot.mjs}"; B="${2:-maxbot.mjs}"
diff -u --label "$A" --label "$B" <(tr -d '\r' < "$A") <(tr -d '\r' < "$B")
