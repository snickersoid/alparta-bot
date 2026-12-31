// Telegram entry point. All logic lives in core.mjs; BOT_PLATFORM selects the adapter.
process.env.BOT_PLATFORM = 'telegram';
await import('./core.mjs');
