// Таблицы базы: создаются и дополняются сами при запуске.
const { DATABASE_URL } = require('./config');
const { pool } = require('./db');

// Returns true when the database is connected and its tables are ready.
async function initDb() {
  if (!DATABASE_URL) {
    console.warn('ВНИМАНИЕ: DATABASE_URL не задан!');
    return false;
  }
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      steam_id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      avatar TEXT,
      profile_url TEXT,
      created_at BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cached_libraries (
      steam_id TEXT PRIMARY KEY REFERENCES users(steam_id) ON DELETE CASCADE,
      games_json TEXT NOT NULL,
      updated_at BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY,
      user_steam_id TEXT NOT NULL REFERENCES users(steam_id) ON DELETE CASCADE,
      app_id INTEGER NOT NULL,
      game_title TEXT NOT NULL,
      game_img TEXT,
      gameplay INTEGER NOT NULL,
      visuals INTEGER NOT NULL,
      narrative INTEGER NOT NULL,
      audio INTEGER NOT NULL,
      emotions INTEGER NOT NULL,
      total INTEGER NOT NULL,
      hours_played REAL,
      text TEXT NOT NULL,
      created_at BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS votes (
      review_id TEXT NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
      user_steam_id TEXT NOT NULL REFERENCES users(steam_id) ON DELETE CASCADE,
      vote INTEGER NOT NULL,
      PRIMARY KEY (review_id, user_steam_id)
    );

    CREATE TABLE IF NOT EXISTS comments (
      id TEXT PRIMARY KEY,
      review_id TEXT NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
      user_steam_id TEXT NOT NULL REFERENCES users(steam_id) ON DELETE CASCADE,
      text TEXT NOT NULL,
      created_at BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reactions (
      review_id TEXT NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
      user_steam_id TEXT NOT NULL REFERENCES users(steam_id) ON DELETE CASCADE,
      emoji TEXT NOT NULL,
      PRIMARY KEY (review_id, user_steam_id, emoji)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      recipient_steam_id TEXT NOT NULL REFERENCES users(steam_id) ON DELETE CASCADE,
      actor_steam_id TEXT NOT NULL REFERENCES users(steam_id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      review_id TEXT REFERENCES reviews(id) ON DELETE CASCADE,
      game_title TEXT,
      payload TEXT,
      is_read BOOLEAN DEFAULT FALSE,
      created_at BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS game_tags (
      app_id INTEGER PRIMARY KEY,
      tags_json TEXT NOT NULL,
      updated_at BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS custom_game_meta (
      game_key TEXT PRIMARY KEY,
      genres_json TEXT NOT NULL DEFAULT '[]',
      tags_json TEXT NOT NULL DEFAULT '[]',
      updated_at BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_game_lists (
      id TEXT PRIMARY KEY,
      user_steam_id TEXT NOT NULL REFERENCES users(steam_id) ON DELETE CASCADE,
      list_type TEXT NOT NULL,
      app_id INTEGER NOT NULL DEFAULT 0,
      game_title TEXT NOT NULL,
      game_img TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at BIGINT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS game_external_ratings (
      game_key TEXT PRIMARY KEY,
      app_id INTEGER NOT NULL DEFAULT 0,
      game_title TEXT NOT NULL,
      mc_score INTEGER,
      mc_url TEXT,
      oc_score INTEGER,
      oc_tier TEXT,
      oc_url TEXT,
      manual_override BOOLEAN DEFAULT FALSE,
      updated_at BIGINT NOT NULL
    );
  `);
  await pool.query(`
    ALTER TABLE reviews ADD COLUMN IF NOT EXISTS ach_unlocked INTEGER;
    ALTER TABLE reviews ADD COLUMN IF NOT EXISTS ach_total INTEGER;
    ALTER TABLE reviews ADD COLUMN IF NOT EXISTS no_narrative BOOLEAN DEFAULT FALSE;
    ALTER TABLE comments ADD COLUMN IF NOT EXISTS reply_to_id TEXT;
    ALTER TABLE comments ADD COLUMN IF NOT EXISTS reply_to_author TEXT;
    ALTER TABLE comments ADD COLUMN IF NOT EXISTS reply_to_text TEXT;
    ALTER TABLE game_tags ADD COLUMN IF NOT EXISTS genres_json TEXT;
    ALTER TABLE game_tags ADD COLUMN IF NOT EXISTS user_tags_json TEXT;
    ALTER TABLE user_game_lists ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE custom_game_meta ADD COLUMN IF NOT EXISTS labels_json TEXT;
    ALTER TABLE game_external_ratings ADD COLUMN IF NOT EXISTS mc_version INTEGER DEFAULT 1;
    ALTER TABLE reviews ADD COLUMN IF NOT EXISTS ach_updated_at BIGINT DEFAULT 0;
    ALTER TABLE reviews ADD COLUMN IF NOT EXISTS current_hours REAL;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS is_banned BOOLEAN DEFAULT FALSE;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS is_trusted BOOLEAN DEFAULT FALSE;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS banned_at BIGINT;
    CREATE TABLE IF NOT EXISTS site_settings (
      key TEXT PRIMARY KEY,
      value TEXT,
      updated_at BIGINT NOT NULL
    );
    ALTER TABLE game_external_ratings ADD COLUMN IF NOT EXISTS oc_checked_at BIGINT;
    CREATE TABLE IF NOT EXISTS api_daily_usage (
      name TEXT PRIMARY KEY,
      day TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      paused_until BIGINT NOT NULL DEFAULT 0
    );
  `);
  await createClientKeysTable().catch(err => console.error('Таблица ключей не создана:', err.message));
  await createCalendarTables().catch(err => console.error('Таблицы календаря не созданы:', err.message));
  console.log('Облачная база PostgreSQL подключена и таблицы готовы.');
  return true;
}

// Ключи для AToQgram: один на человека, хранится только отпечаток.
async function createClientKeysTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS client_keys (
      user_steam_id TEXT PRIMARY KEY REFERENCES users(steam_id) ON DELETE CASCADE,
      key_hash TEXT NOT NULL UNIQUE,
      created_at BIGINT NOT NULL
    );
    ALTER TABLE client_keys ENABLE ROW LEVEL SECURITY;
  `);
}

// Календарь: игра одна на всех, а ждут её разные люди. Без него сайт всё равно открывается.
async function createCalendarTables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS calendar_games (
      game_key TEXT PRIMARY KEY,
      app_id INTEGER NOT NULL DEFAULT 0,
      title TEXT NOT NULL,
      img TEXT,
      is_dlc BOOLEAN NOT NULL DEFAULT FALSE,
      release_kind TEXT NOT NULL,
      release_at BIGINT,
      release_period TEXT,
      released BOOLEAN NOT NULL DEFAULT FALSE,
      checked_at BIGINT NOT NULL,
      created_at BIGINT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS calendar_waits (
      game_key TEXT NOT NULL REFERENCES calendar_games(game_key) ON DELETE CASCADE,
      user_steam_id TEXT NOT NULL REFERENCES users(steam_id) ON DELETE CASCADE,
      created_at BIGINT NOT NULL,
      PRIMARY KEY (game_key, user_steam_id)
    );
    CREATE TABLE IF NOT EXISTS calendar_birthdays (
      user_steam_id TEXT PRIMARY KEY REFERENCES users(steam_id) ON DELETE CASCADE,
      day INTEGER NOT NULL,
      month INTEGER NOT NULL,
      updated_at BIGINT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS calendar_meetups (
      id TEXT PRIMARY KEY,
      author_steam_id TEXT NOT NULL REFERENCES users(steam_id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      note TEXT,
      starts_at BIGINT NOT NULL,
      created_at BIGINT NOT NULL
    );
    -- Supabase сам открывает новые таблицы наружу через свой API. Сайту этот вход не нужен, поэтому он закрыт.
    ALTER TABLE calendar_games ENABLE ROW LEVEL SECURITY;
    ALTER TABLE calendar_waits ENABLE ROW LEVEL SECURITY;
    ALTER TABLE calendar_birthdays ENABLE ROW LEVEL SECURITY;
    ALTER TABLE calendar_meetups ENABLE ROW LEVEL SECURITY;
  `);
}

module.exports = { initDb };
