// MAX entry point. All logic lives in core.mjs; BOT_PLATFORM selects the adapter.
process.env.BOT_PLATFORM = 'max';
await import('./core.mjs');
