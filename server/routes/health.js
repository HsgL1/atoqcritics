// Проверка, что сайт и база живы.
const express = require('express');
const { DATABASE_URL } = require('../config');
const { pool } = require('../db');

const router = express.Router();

// Health check for the daily keep-alive (GitHub Actions). It reads one real
// table, so the visit counts as database activity and the free Supabase
// project is not paused for inactivity. It makes no OpenCritic requests.
router.get('/api/health', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!DATABASE_URL) return res.status(503).json({ ok: false, db: false });
  try {
    await pool.query('SELECT 1 FROM users LIMIT 1');
    res.json({ ok: true, db: true });
  } catch (err) {
    console.error('Health check DB error:', err.message);
    res.status(503).json({ ok: false, db: false });
  }
});

module.exports = router;
