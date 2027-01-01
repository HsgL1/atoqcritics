// Запуск сайта: собирает части из папки server/ и открывает порт.
require('dotenv').config();
const path = require('path');
const express = require('express');
const { PORT } = require('./server/config');
const { initDb } = require('./server/schema');
const { loadVisitor } = require('./server/access');
const { backfillAchievements, refreshAllIncompleteAchievements } = require('./server/achievements');
const { backfillGameTags } = require('./server/game-tags');
const { backfillExternalRatings } = require('./server/critic-ratings');
const { refreshCalendarGames } = require('./server/calendar');

const HOUR_MS = 60 * 60 * 1000;

// Ошибка в одном запросе не должна останавливать весь сайт.
process.on('unhandledRejection', err => console.error('Необработанная ошибка:', err));

const app = express();
app.set('trust proxy', 1);
// Marks answers of this server, so the page and its service worker can tell them
// from the hosting's own page shown while the free server is waking up.
app.use((req, res, next) => {
  res.setHeader('X-Atoq-App', '1');
  next();
});
app.use(express.json({ limit: '5mb' }));
app.use(require('./server/routes/page'));
app.use(express.static(path.join(__dirname, 'public')));

app.use(require('./server/routes/health'));
app.use(require('./server/routes/steam-art'));
app.use(loadVisitor);
app.use(require('./server/routes/auth'));
app.use(require('./server/routes/admin'));
app.use(require('./server/routes/steam'));
app.use(require('./server/routes/reviews'));
app.use(require('./server/routes/notifications'));
app.use(require('./server/routes/games'));
app.use(require('./server/routes/lists'));
app.use(require('./server/routes/calendar'));
app.use(require('./server/routes/client'));

// Background work: fills in what is missing at the start, then repeats on a timer.
function startBackfills() {
  backfillAchievements().catch(() => {});
  backfillGameTags().catch(() => {});
  backfillExternalRatings().catch(() => {});
  refreshCalendarGames();
}
setInterval(() => {
  backfillExternalRatings().catch(() => {});
}, 4 * HOUR_MS);
setInterval(() => {
  refreshAllIncompleteAchievements().catch(() => {});
}, 3 * HOUR_MS);
setInterval(refreshCalendarGames, 3 * HOUR_MS);

initDb()
  .then(dbReady => {
    if (dbReady) startBackfills();
    app.listen(PORT, () => console.log(`AToQcritics server running on port ${PORT}`));
  })
  .catch(err => {
    console.error('Не удалось инициализировать базу данных:', err);
    process.exit(1);
  });
