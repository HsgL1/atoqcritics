// Лента обзоров: собирает обзоры с голосами, комментариями и оценками критиков.
const { pool } = require('./db');

// The whole feed, or with `onlyId` just that review in the same form.
async function hydrateReviews(onlyId = null) {
  const args = onlyId ? [onlyId] : [];
  const ofReview = col => onlyId ? `WHERE ${col} = $1` : '';
  const ofGame = onlyId ? `WHERE game_key = (
      SELECT CASE WHEN app_id > 0 THEN 'steam_' || app_id::text ELSE 'custom_' || LOWER(TRIM(game_title)) END
      FROM reviews WHERE id = $1
    )` : '';
  const [revRes, voteRes, commRes, reactRes, customMetaRes, extRatingsRes] = await Promise.all([
    pool.query(`
      SELECT r.*, u.name AS author_name, u.avatar AS author_avatar, u.profile_url AS author_url, gt.tags_json AS game_tags_json, gt.genres_json AS game_genres_json, gt.user_tags_json AS game_user_tags_json
      FROM reviews r
      JOIN users u ON u.steam_id = r.user_steam_id
      LEFT JOIN game_tags gt ON gt.app_id = r.app_id
      ${ofReview('r.id')}
      ORDER BY r.created_at DESC
    `, args),
    pool.query(`SELECT * FROM votes ${ofReview('review_id')}`, args),
    pool.query(`
      SELECT c.*, u.name AS author_name, u.avatar AS author_avatar
      FROM comments c
      JOIN users u ON u.steam_id = c.user_steam_id
      ${ofReview('c.review_id')}
      ORDER BY c.created_at ASC
    `, args),
    pool.query(`SELECT * FROM reactions ${ofReview('review_id')}`, args),
    pool.query(`SELECT * FROM custom_game_meta ${ofGame}`, args),
    pool.query(`SELECT * FROM game_external_ratings ${ofGame}`, args)
  ]);

  const extRatingsMap = {};
  extRatingsRes.rows.forEach(er => {
    extRatingsMap[er.game_key] = {
      mcScore: er.mc_score !== null && er.mc_score !== undefined ? Number(er.mc_score) : null,
      mcUrl: er.mc_url || null,
      ocScore: er.oc_score !== null && er.oc_score !== undefined ? Number(er.oc_score) : null,
      ocTier: er.oc_tier || null,
      ocUrl: er.oc_url || null
    };
  });

  const customMetaMap = {};
  customMetaRes.rows.forEach(cm => {
    try {
      customMetaMap[cm.game_key] = {
        genres: JSON.parse(cm.genres_json || '[]'),
        labels: JSON.parse(cm.labels_json || '[]'),
        tags: JSON.parse(cm.tags_json || '[]')
      };
    } catch {}
  });

  const mergeUnique = (a, b) => {
    const out = [];
    const seen = new Set();
    [...(a || []), ...(b || [])].forEach(item => {
      const clean = String(item || '').trim();
      if (clean && !seen.has(clean.toLowerCase())) {
        seen.add(clean.toLowerCase());
        out.push(clean);
      }
    });
    return out;
  };

  const likesMap = {};
  const dislikesMap = {};
  voteRes.rows.forEach(v => {
    if (v.vote === 1) (likesMap[v.review_id] ||= []).push(v.user_steam_id);
    if (v.vote === -1) (dislikesMap[v.review_id] ||= []).push(v.user_steam_id);
  });

  const commentsMap = {};
  commRes.rows.forEach(c => {
    (commentsMap[c.review_id] ||= []).push({
      id: c.id,
      userId: c.user_steam_id,
      authorName: c.author_name,
      authorAvatar: c.author_avatar,
      text: c.text,
      replyToId: c.reply_to_id || null,
      replyToAuthor: c.reply_to_author || null,
      replyToText: c.reply_to_text || null,
      createdAt: Number(c.created_at)
    });
  });

  const reactionsMap = {};
  reactRes.rows.forEach(rx => {
    const bucket = (reactionsMap[rx.review_id] ||= {});
    (bucket[rx.emoji] ||= []).push(rx.user_steam_id);
  });

  return revRes.rows.map(r => {
    const gKey = r.app_id > 0 ? `steam_${r.app_id}` : `custom_${String(r.game_title || '').trim().toLowerCase()}`;
    const cMeta = customMetaMap[gKey] || { genres: [], tags: [] };
    const baseGenres = r.app_id > 0
      ? (r.game_genres_json ? JSON.parse(r.game_genres_json) : (r.game_tags_json ? JSON.parse(r.game_tags_json) : []))
      : ['Сторонняя игра'];
    const baseTags = r.app_id > 0
      ? (r.game_user_tags_json ? JSON.parse(r.game_user_tags_json) : [])
      : [];
    return {
    id: r.id,
    userId: r.user_steam_id,
    authorName: r.author_name,
    authorAvatar: r.author_avatar,
    appId: r.app_id,
    gameTitle: r.game_title,
    gameImg: r.game_img,
    gameGenres: mergeUnique(baseGenres, cMeta.genres),
    gameLabels: mergeUnique(baseTags, cMeta.labels),
    gameTags: mergeUnique([], cMeta.tags),
    customGenres: cMeta.genres,
    customLabels: cMeta.labels || [],
    customTags: cMeta.tags,
    externalRatings: extRatingsMap[gKey] || null,
    scores: {
      gameplay: r.gameplay,
      visuals: r.visuals,
      narrative: r.narrative,
      audio: r.audio,
      emotions: r.emotions
    },
    total: r.total,
    noNarrative: Boolean(r.no_narrative),
    hoursPlayed: r.hours_played !== null && r.hours_played !== undefined ? Number(r.hours_played) : null,
    currentHours: r.current_hours !== null && r.current_hours !== undefined ? Number(r.current_hours) : null,
    achUnlocked: r.ach_unlocked !== null && r.ach_unlocked !== undefined ? Number(r.ach_unlocked) : null,
    achTotal: r.ach_total !== null && r.ach_total !== undefined ? Number(r.ach_total) : null,
    text: r.text,
    createdAt: Number(r.created_at),
    likes: likesMap[r.id] || [],
    dislikes: dislikesMap[r.id] || [],
    comments: commentsMap[r.id] || [],
    reactions: reactionsMap[r.id] || {}
    };
  });
}

// A like, a reaction or a comment changes one review, so a page that asks with ?one=1
// gets only that review. Pages opened before this version still get the whole feed.
async function changedReviews(req, reviewId) {
  if (req.query.one !== '1') return { reviews: await hydrateReviews() };
  const [review] = await hydrateReviews(reviewId);
  return { review: review || null };
}

module.exports = { hydrateReviews, changedReviews };
