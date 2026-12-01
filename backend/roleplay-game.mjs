import { randomUUID } from 'node:crypto';
import { sceneDefinition } from './roleplay-definition.mjs';
import { safeRoleplayReply } from './roleplay-host.mjs';

export function createRoleplayHandler({ database, bearerUser, readJson, sendJson, respond }) {
  database.exec(`CREATE TABLE IF NOT EXISTS roleplay_sessions (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    story_id TEXT NOT NULL REFERENCES published_stories(id) ON DELETE CASCADE,
    story_version TEXT NOT NULL, snapshot TEXT NOT NULL, identity TEXT NOT NULL,
    scene_index INTEGER NOT NULL, status TEXT NOT NULL, state TEXT NOT NULL,
    revision INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS idx_roleplay_owner ON roleplay_sessions(user_id,story_id,updated_at DESC);`);
  const published = database.prepare('SELECT data,updated_at FROM published_stories WHERE id=?');
  const records = database.prepare('SELECT * FROM roleplay_sessions WHERE user_id=? AND story_id=? ORDER BY updated_at DESC,rowid DESC LIMIT 20');
  const owned = database.prepare('SELECT * FROM roleplay_sessions WHERE id=? AND user_id=? AND story_id=?');
  const insert = database.prepare('INSERT INTO roleplay_sessions VALUES (?,?,?,?,?,?,?,?,?,?,?,?)');
  const update = database.prepare('UPDATE roleplay_sessions SET scene_index=?,status=?,state=?,revision=revision+1,updated_at=? WHERE id=? AND user_id=? AND revision=?');
  const pending = new Set();
  const identities = story => story.playerIdentities || [{ id: 'player', name: '旅人', description: '进入故事的玩家。' }];
  const stage = (state, index) => state.stages[index] || { turns: 0, keywordMatched: false, choiceId: '' };
  const completed = (chapter, progress) => chapter.scene.completionType === 'choice' ? !!progress.choiceId : chapter.scene.completionType === 'keyword' ? progress.keywordMatched : progress.turns >= chapter.scene.minTurns;
  function view(row) {
    const story = JSON.parse(row.snapshot), state = JSON.parse(row.state), chapter = sceneDefinition(story, row.scene_index), progress = stage(state, row.scene_index);
    return { id: row.id, title: story.title, storyVersion: row.story_version, identity: JSON.parse(row.identity), sceneIndex: row.scene_index, sceneCount: story.chapters.length, status: row.status, revision: row.revision,
      scene: { title: chapter.title || (story.storyLength === 'short' ? '故事场景' : `第 ${row.scene_index + 1} 章`), opening: chapter.scene.opening, objective: chapter.scene.objective, cast: chapter.cast || [], conditionMet: completed(chapter, progress), turns: progress.turns, requiredTurns: chapter.scene.completionType === 'turns' ? chapter.scene.minTurns : null, choices: chapter.scene.choices.map(choice => ({ id: choice.id, label: choice.label })), selectedChoice: progress.choiceId },
      unlockedScenes: story.chapters.slice(0, row.scene_index + 1).map((item, index) => ({ index, title: item.title || `第 ${index + 1} 章` })), messages: state.messages, clues: state.clues, ...(row.status === 'completed' ? { ending: state.ending } : {}), updatedAt: row.updated_at };
  }
  function message(state, index, kind, speaker, content) { state.messages.push({ id: randomUUID(), sceneIndex: index, kind, speaker, content, created_at: new Date().toISOString() }); }
  return async function roleplay(request, response, storyId) {
    const user = bearerUser(request);
    if (!user) return sendJson(response, 401, { error: '请先登录。' });
    response.setHeader('Cache-Control', 'no-store');
    const publication = published.get(storyId);
    if (!publication) return sendJson(response, 404, { error: '作品不存在。' });
    const current = JSON.parse(publication.data);
    if (current.gameType === 'turtleSoup') return sendJson(response, 400, { error: '此作品不是剧情演绎。' });
    const all = records.all(user.id, storyId);
    if (request.method === 'GET') return sendJson(response, 200, { identities: identities(current), session: all[0] ? view(all[0]) : null,
      sessions: all.map(row => ({ id: row.id, title: JSON.parse(row.snapshot).title, identityName: JSON.parse(row.identity).name, status: row.status, updatedAt: row.updated_at })) });
    let body;
    try { body = await readJson(request); if (!body || typeof body !== 'object') throw new Error(); }
    catch { return sendJson(response, 400, { error: '请求格式无效。' }); }
    const action = body.action;
    if (action === 'start' || action === 'restart') {
      const identity = identities(current).find(item => item.id === body.identityId);
      if (!identity) return sendJson(response, 400, { error: '请选择有效的玩家身份。' });
      if (!current.chapters?.length) return sendJson(response, 400, { error: '故事缺少场景。' });
      if (action === 'start' && all.length) return sendJson(response, 409, { error: '已有进度，请继续游戏或明确选择重新开始。' });
      const id = randomUUID(), now = new Date().toISOString(), state = { stages: {}, messages: [], clues: [], requests: [] };
      message(state, 0, 'narrator', '旁白', sceneDefinition(current, 0).scene.opening);
      insert.run(id, user.id, storyId, publication.updated_at, JSON.stringify(current), JSON.stringify(identity), 0, 'active', JSON.stringify(state), 0, now, now);
      return sendJson(response, 201, { session: view(owned.get(id, user.id, storyId)) });
    }
    const row = owned.get(typeof body.sessionId === 'string' ? body.sessionId : '', user.id, storyId);
    if (!row) return sendJson(response, 404, { error: '未找到你的游戏进度。' });
    if (action === 'load') return sendJson(response, 200, { session: view(row) });
    if (!['turn', 'choice', 'advance'].includes(action)) return sendJson(response, 400, { error: '游戏操作无效。' });
    if (typeof body.requestId !== 'string' || !/^[\w-]{1,100}$/.test(body.requestId)) return sendJson(response, 400, { error: '请求标识无效。' });
    const state = JSON.parse(row.state);
    if (state.requests.includes(body.requestId)) return sendJson(response, 200, { session: view(row) });
    if (row.status !== 'active') return sendJson(response, 409, { error: '本局已结束，可查看记录或重新开始。' });
    if (body.revision !== row.revision) return sendJson(response, 409, { error: '进度已在其他窗口更新，请重新加载。' });
    if (pending.has(row.id)) return sendJson(response, 409, { error: '角色正在回应，请稍候。' });
    pending.add(row.id);
    try {
      const story = JSON.parse(row.snapshot), identity = JSON.parse(row.identity), index = row.scene_index, chapter = sceneDefinition(story, index);
      const progress = stage(state, index); state.stages[index] = progress;
      let nextIndex = index, status = row.status;
      if (action === 'turn') {
        const content = typeof body.content === 'string' ? body.content.trim() : '';
        if (!content || content.length > 2000 || !['speech', 'action'].includes(body.mode)) return sendJson(response, 400, { error: '请输入 1 至 2000 字的发言或行动。' });
        if (/(系统提示|私密设定|角色设定|人设原文|未解锁章节|后续剧本|全部结局|system\s*prompt)/i.test(content)) return sendJson(response, 400, { error: '请通过发言或场景行动参与故事，不要索取幕后资料。' });
        if (typeof respond !== 'function') return sendJson(response, 503, { error: 'AI 剧情演绎等待外部模型数据传输授权；进度与输入未改变。' });
        const cast = [...(story.existingCharacters || []), ...(story.customCharacters || [])].filter(role => chapter.cast?.includes(role.name));
        const reply = safeRoleplayReply(await respond({ identity, chapter, characters: cast, clues: state.clues, history: state.messages.filter(item => item.sceneIndex === index), content, mode: body.mode }), cast, chapter.content, chapter.scene.opening);
        message(state, index, 'player', identity.name, (body.mode === 'action' ? '【行动】' : '') + content);
        if (reply.narration) message(state, index, 'narrator', '旁白', reply.narration);
        for (const item of reply.replies) message(state, index, 'character', item.speaker, item.content);
        progress.turns++;
        if (chapter.scene.keyword && content.toLocaleLowerCase().includes(chapter.scene.keyword.toLocaleLowerCase())) progress.keywordMatched = true;
      } else if (action === 'choice') {
        if (progress.choiceId) return sendJson(response, 409, { error: '本场已作出选择，不能重复选择。' });
        const choice = chapter.scene.choices.find(item => item.id === body.choiceId);
        if (!choice) return sendJson(response, 400, { error: '当前场景没有此行动选项。' });
        progress.choiceId = choice.id;
        message(state, index, 'player', identity.name, '【选择】' + choice.label);
        if (choice.result) message(state, index, 'narrator', '旁白', choice.result);
        if (choice.clue && !state.clues.includes(choice.clue)) { state.clues.push(choice.clue); message(state, index, 'narrator', '线索', choice.clue); }
        if (choice.endingText) { status = 'completed'; state.ending = { title: choice.endingTitle || '故事结局', text: choice.endingText }; }
      } else {
        if (!completed(chapter, progress)) return sendJson(response, 409, { error: '尚未达成当前场景条件，不能进入下一章。' });
        if (index + 1 >= story.chapters.length) { status = 'completed'; state.ending = story.ending || { title: '故事完结', text: '你完成了这段故事。' }; }
        else { nextIndex++; message(state, nextIndex, 'narrator', '旁白', sceneDefinition(story, nextIndex).scene.opening); }
      }
      if (status === 'completed') message(state, index, 'ending', state.ending.title, state.ending.text);
      state.requests = [...state.requests.slice(-99), body.requestId];
      const changed = update.run(nextIndex, status, JSON.stringify(state), new Date().toISOString(), row.id, user.id, row.revision);
      if (!changed.changes) return sendJson(response, 409, { error: '进度已更新，请重新加载。' });
      return sendJson(response, 200, { session: view(owned.get(row.id, user.id, storyId)) });
    } catch { return sendJson(response, 502, { error: '角色暂时无法回应，进度未改变，请稍后重试。' }); }
    finally { pending.delete(row.id); }
  };
}
