import { randomUUID } from 'node:crypto';
import { resolveSoupHost } from './soup-host.mjs';
import { normalizeRoleplayDefinition } from './roleplay-definition.mjs';
import { createStoryEngagementStore } from './story-engagement.mjs';

// Published snapshots are independent from the author's in-browser drafts.
export function createStoryHandlers({ database, bearerUser, readJson, sendJson, isAdmin = () => false }) {
  database.exec(`CREATE TABLE IF NOT EXISTS published_stories (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    draft_id TEXT NOT NULL, data TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
    UNIQUE(user_id, draft_id));
    CREATE INDEX IF NOT EXISTS idx_published_stories_updated ON published_stories(updated_at DESC);`);
  const engagement = createStoryEngagementStore(database);
  const find = database.prepare('SELECT id FROM published_stories WHERE user_id = ? AND draft_id = ?');
  const upsert = database.prepare(`INSERT INTO published_stories VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, draft_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`);
  const select = `SELECT s.id, s.user_id AS authorId, s.draft_id AS draftId, s.data,
    s.created_at AS createdAt, s.updated_at AS updatedAt,
    COALESCE(NULLIF(u.display_name, ''), '作者') AS authorName
    FROM published_stories s JOIN users u ON u.id = s.user_id`;
  const list = database.prepare(select + ' ORDER BY s.updated_at DESC, s.id');
  const own = database.prepare(select + ' WHERE s.user_id = ? ORDER BY s.updated_at DESC, s.id');
  const get = database.prepare(select + ' WHERE s.id = ?');
  // Reconstruct an editable copy of a published snapshot when this browser has no draft.
  // Never send this private author payload through the public story list.
  function authorRecord(row) {
    const value = JSON.parse(row.data);
    const existing = (value.existingCharacters || []).map((role, index) => ({ ...role, id: 'restored-existing-' + index }));
    const custom = (value.customCharacters || []).map((role, index) => ({ id: 'restored-custom-' + index, name: role.name, description: role.traits, selected: true }));
    const roles = [...existing.map(role => ({ id: 'existing:' + role.id, name: role.name })), ...custom.map(role => ({ id: 'custom:' + role.id, name: role.name }))];
    const chapters = (value.chapters || []).map(chapter => ({ ...chapter, castIds: roles.filter(role => !chapter.cast || chapter.cast.includes(role.name)).map(role => role.id) }));
    const data = { ...value, chapters, shortContent: value.storyLength === 'short' ? chapters[0]?.content || '' : '',
      shortCastIds: chapters[0]?.castIds, shortScene: chapters[0]?.scene,
      endingTitle: value.ending?.title || '', endingText: value.ending?.text || '',
      characterIds: existing.map(role => role.id), customCharacters: custom, roleplayPolicy: { existingCharacters: existing } };
    return { id: row.draftId, status: 'work', published: true, title: value.title, genre: value.genre, summary: value.summary,
      gameType: value.gameType, storyLength: value.storyLength, chapterCount: chapters.length, updatedAt: row.updatedAt, data: JSON.stringify(data) };
  }
  function publicStory(row, user, detail = false) {
    const { data, ...meta } = row;
    const value = JSON.parse(data);
    const canViewSecrets = detail && (row.authorId === user.id || isAdmin(user));
    const roles = items => (Array.isArray(items) ? items : []).map(role => ({ name: role.name, ...(canViewSecrets ? { traits: role.traits } : {}) }));
    const soup = value.turtleSoup;
    return { ...meta, ...engagement.stats(row.id, user.id), title: value.title, genre: value.genre, summary: value.summary,
      gameType: value.gameType === 'turtleSoup' ? 'turtleSoup' : 'roleplay', storyLength: value.storyLength || 'long',
      publicOpening: value.gameType === 'turtleSoup' ? value.turtleSoup?.surface || '' : value.chapters?.[0]?.scene?.opening || '选择玩家身份，开启你的故事。',
      ...(value.gameType === 'turtleSoup' ? { hostName: resolveSoupHost(value).name } : {}),
      chapters: canViewSecrets || value.gameType === 'turtleSoup' ? value.chapters || [] : [], chapterCount: value.chapters?.length || 0,
      playerIdentities: value.playerIdentities || [{ id: 'player', name: '旅人', description: '进入故事的玩家。' }],
      customCharacters: roles(value.customCharacters), existingCharacters: roles(value.existingCharacters), canViewSecrets,
      ...(soup ? { turtleSoup: { surface: soup.surface, difficulty: soup.difficulty, hintLimit: soup.hintLimit, hintsUsed: soup.hintsUsed, status: soup.status,
        ...(canViewSecrets ? { base: soup.base, keyPoints: soup.keyPoints || [] } : {}) } } : {}) };
  }
  function text(value, max, label, required = false) {
    if (typeof value !== 'string' || value.length > max || (required && !value.trim())) throw new Error(label + '未填写或超出长度限制。');
    return value.trim();
  }
  return async function stories(request, response, storyId) {
    const user = bearerUser(request);
    if (!user) return sendJson(response, 401, { error: '请先登录。' });
    response.setHeader('Cache-Control', 'no-store');
    if (request.method === 'GET' && storyId === 'mine') return sendJson(response, 200, { records: own.all(user.id).map(authorRecord) });
    if (request.method === 'GET' && storyId) {
      const row = get.get(storyId);
      return row ? sendJson(response, 200, { story: publicStory(row, user, true) }) : sendJson(response, 404, { error: '作品不存在或已被移除。' });
    }
    if (request.method === 'GET') return sendJson(response, 200, { stories: list.all().map(row => publicStory(row, user)) });
    let draftId, snapshot;
    try {
      const body = await readJson(request);
      draftId = text(body.draftId, 100, '作品标识', true);
      const value = body.data;
      if (!value || JSON.stringify(value).length > 2000000) throw new Error('作品内容过大或无效。');
      if (value.gameType !== undefined && !['roleplay', 'turtleSoup'].includes(value.gameType)) throw new Error('玩法分类无效。');
      const gameType = value.gameType === 'turtleSoup' ? 'turtleSoup' : 'roleplay';
      if (value.storyLength !== undefined && !['long', 'short'].includes(value.storyLength)) throw new Error('故事篇幅无效。');
      const storyLength = value.storyLength === 'short' ? 'short' : 'long';
      const sourceChapters = gameType === 'turtleSoup' ? [] : storyLength === 'short' ? [{ title: '', content: value.shortContent, castIds: value.shortCastIds }] : value.chapters;
      if (!Array.isArray(sourceChapters) || (gameType === 'roleplay' && !sourceChapters.length) || sourceChapters.length > 100) throw new Error('作品需要 1 至 100 章正文。');
      const custom = value.customCharacters || [];
      if (!Array.isArray(custom) || custom.length > 100) throw new Error('自创角色数据无效。');
      const existing = value.roleplayPolicy?.existingCharacters || [];
      if (!Array.isArray(existing) || existing.length > 100) throw new Error('已有角色数据无效。');
      const cast = [
        ...existing.map((role, index) => ({ id: 'existing:' + (role?.id ?? index), name: text(role?.name, 80, '已有角色姓名', true) })),
        ...custom.map((role, index) => ({ id: 'custom:' + (role?.id ?? index), name: text(role?.name, 80, '角色姓名', true) })),
      ];
      const chapters = sourceChapters.map(ch => {
        if (ch?.castIds !== undefined && (!Array.isArray(ch.castIds) || ch.castIds.length > 200 || ch.castIds.some(id => typeof id !== 'string'))) throw new Error('参演角色选择无效。');
        return { title: text(ch?.title, 80, '章节标题'), content: text(ch?.content, 20000, '章节正文'),
          cast: cast.filter(role => ch.castIds === undefined || ch.castIds.includes(role.id)).map(role => role.name) };
      });
      if (gameType === 'roleplay' && !chapters.some(ch => ch.content)) throw new Error('请先填写故事正文，再发布作品。');
      let turtleSoup;
      if (gameType === 'turtleSoup') {
        const soup = value.turtleSoup;
        if (!soup || !['easy', 'medium', 'hard'].includes(soup.difficulty) || !['not_started', 'in_progress', 'completed'].includes(soup.status)) throw new Error('请正确设置海龟汤难度和当前状态。');
        if (!Number.isInteger(soup.hintLimit) || soup.hintLimit < 0 || soup.hintLimit > 100 || !Number.isInteger(soup.hintsUsed) || soup.hintsUsed < 0 || soup.hintsUsed > soup.hintLimit) throw new Error('提示次数需为整数，已用次数不得超过上限（0 至 100）。');
        if (soup.keyPoints !== undefined && (!Array.isArray(soup.keyPoints) || soup.keyPoints.some(point => typeof point !== 'string'))) throw new Error('必猜关键点格式无效。');
        const keyPoints = (soup.keyPoints || []).map(point => text(point, 500, '必猜关键点')).filter(Boolean);
        if (keyPoints.length > 20) throw new Error('必猜关键点最多20项。');
        turtleSoup = { surface: text(soup.surface, 20000, '汤面', true), base: text(soup.base, 20000, '汤底', true), keyPoints,
          difficulty: soup.difficulty, hintLimit: soup.hintLimit, hintsUsed: soup.hintsUsed, status: soup.status };
      }
      snapshot = { title: text(value.title, 80, '故事名称', true), genre: text(value.genre, 30, '故事类型', true),
        summary: text(value.summary, 500, '故事简介'), storyLength, gameType, chapters, ...(turtleSoup ? { turtleSoup } : {}),
        customCharacters: custom.map(role => ({ name: text(role?.name, 80, '角色姓名', true), traits: text(role?.description, 3000, '角色设定', true) })),
        existingCharacters: existing.map(role => ({ name: text(role?.name, 80, '已有角色姓名', true), traits: text(role?.traits || '', 10000, '已有角色设定') })) };
      if (gameType === 'roleplay') Object.assign(snapshot, normalizeRoleplayDefinition(value, chapters));
    } catch (error) { return sendJson(response, 400, { error: error.message || '作品内容无效。' }); }
    const previous = find.get(user.id, draftId);
    const id = previous?.id || randomUUID();
    const now = new Date().toISOString();
    upsert.run(id, user.id, draftId, JSON.stringify(snapshot), now, now);
    return sendJson(response, previous ? 200 : 201, { story: publicStory(get.get(id), user) });
  };
}
