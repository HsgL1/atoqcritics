// Страница сайта. Собирается один раз при запуске сервера.
const express = require('express');
const { buildPage } = require('../page');

const router = express.Router();
const page = buildPage();

router.get(['/', '/index.html'], (req, res) => {
  res.set('Cache-Control', 'public, max-age=0');
  res.type('html').send(page);
});

module.exports = router;
