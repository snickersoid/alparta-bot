// pm2 processes of the two entry points. Both load the same core; they differ only in BOT_PLATFORM.
module.exports = {
  apps: [
    { name: 'alparta-bot', script: 'bot.mjs' },
    { name: 'alparta-max', script: 'maxbot.mjs' },
  ],
};
