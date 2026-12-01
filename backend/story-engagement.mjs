export function createStoryEngagementStore(database) {
  database.exec(`CREATE TABLE IF NOT EXISTS story_engagement (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    story_id TEXT NOT NULL REFERENCES published_stories(id) ON DELETE CASCADE,
    vote INTEGER NOT NULL DEFAULT 0 CHECK(vote IN (-1,0,1)),
    favorite INTEGER NOT NULL DEFAULT 0 CHECK(favorite IN (0,1)),
    PRIMARY KEY(user_id,story_id));
    CREATE INDEX IF NOT EXISTS idx_story_engagement_story ON story_engagement(story_id);
    CREATE TABLE IF NOT EXISTS story_engagement_imports(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,completed_at TEXT NOT NULL);`);
  const get = database.prepare('SELECT vote,favorite FROM story_engagement WHERE user_id=? AND story_id=?');
  const total = database.prepare(`SELECT COALESCE(SUM(vote + 2*favorite),0) AS heat,
    COALESCE(SUM(vote=1),0) AS likeCount, COALESCE(SUM(vote=-1),0) AS dislikeCount,
    COALESCE(SUM(favorite),0) AS favoriteCount FROM story_engagement WHERE story_id=?`);
  const put = database.prepare('INSERT INTO story_engagement VALUES (?,?,?,?) ON CONFLICT(user_id,story_id) DO UPDATE SET vote=excluded.vote,favorite=excluded.favorite');
  const imported = database.prepare('SELECT user_id FROM story_engagement_imports WHERE user_id=?');
  const legacyInsert = database.prepare('INSERT OR IGNORE INTO story_engagement SELECT ?,id,?,? FROM published_stories WHERE id=?');
  return {
    stats(storyId, userId) {
      const own = get.get(userId, storyId);
      return { ...total.get(storyId), myVote: own?.vote === 1 ? 'like' : own?.vote === -1 ? 'dislike' : null, favorited: !!own?.favorite };
    },
    set(userId, storyId, patch) {
      const own = get.get(userId, storyId) || { vote: 0, favorite: 0 };
      put.run(userId, storyId, Object.hasOwn(patch, 'vote') ? patch.vote === 'like' ? 1 : patch.vote === 'dislike' ? -1 : 0 : own.vote, Object.hasOwn(patch, 'favorite') ? Number(patch.favorite) : own.favorite);
      return this.stats(storyId, userId);
    },
    importLegacy(userId, entries) {
      if (imported.get(userId)) return false;
      database.exec('BEGIN IMMEDIATE');
      try {
        for (const entry of entries) legacyInsert.run(userId, entry.vote === 'like' ? 1 : entry.vote === 'dislike' ? -1 : 0, Number(entry.favorite), entry.storyId);
        database.prepare('INSERT INTO story_engagement_imports VALUES (?,?)').run(userId, new Date().toISOString());
        database.exec('COMMIT'); return true;
      } catch (error) { database.exec('ROLLBACK'); throw error; }
    },
  };
}

export function createStoryEngagementHandler({ database, bearerUser, readJson, sendJson }) {
  const store = createStoryEngagementStore(database);
  const exists = database.prepare('SELECT id FROM published_stories WHERE id=?');
  return async function engagement(request, response, storyId) {
    const user = bearerUser(request);
    if (!user) return sendJson(response, 401, { error: '请先登录。' });
    response.setHeader('Cache-Control', 'no-store');
    let body;
    try { body = await readJson(request); }
    catch { return sendJson(response, 400, { error: '互动数据格式无效。' }); }
    if (!storyId) {
      const entries = body?.entries;
      if (!Array.isArray(entries) || entries.length > 1000 || entries.some(item => !item || typeof item.storyId !== 'string' || item.storyId.length > 100 || ![null, 'like', 'dislike'].includes(item.vote) || typeof item.favorite !== 'boolean')) return sendJson(response, 400, { error: '旧互动记录格式无效。' });
      return sendJson(response, 200, { imported: store.importLegacy(user.id, entries) });
    }
    if (!exists.get(storyId)) return sendJson(response, 404, { error: '故事不存在。' });
    if (!body || typeof body !== 'object' || (!Object.hasOwn(body, 'vote') && !Object.hasOwn(body, 'favorite')) || (Object.hasOwn(body, 'vote') && ![null, 'like', 'dislike'].includes(body.vote)) || (Object.hasOwn(body, 'favorite') && typeof body.favorite !== 'boolean')) return sendJson(response, 400, { error: '请选择有效的点赞、拉踩或收藏状态。' });
    return sendJson(response, 200, { engagement: store.set(user.id, storyId, body) });
  };
}
