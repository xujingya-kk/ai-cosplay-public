import { randomUUID } from 'node:crypto';
import { normalizeSoupReply, resolveSoupHost, soupReplies } from './soup-host.mjs';
import { validateSoupAssessment } from './soup-judge.mjs';
import { soupHints, hintMessage, validateHintChoice } from './soup-hints.mjs';

export const soupNotices = {
  offer: '你已经猜出关键点，是否结束并查看汤底？选择“是”查看答案，选择“否”继续提问。',
  continue: '好的，继续提问。想查看答案时，可以说“申请揭晓”。',
  passed: '通关成功！你已完整还原真相。',
  incomplete: '尚未完整还原',
  contradiction: '存在关键矛盾',
  revealed: '本局已结束，下面是汤底答案。',
};
function safeAnswer(answer) {
  if (answer === '好的，继续提问。想查看答案时，可以说“结束”。') return soupNotices.continue;
  if (soupHints.some(hint => hintMessage(hint) === answer)) return answer;
  if ([...soupReplies, ...Object.values(soupNotices)].includes(answer)) return answer;
  if (soupReplies.some(reply => answer === reply + '\n\n' + soupNotices.offer)) return answer;
  return normalizeSoupReply(answer);
}
const intent = text => text.trim().replace(/[\s，。！？!?,.]/g, '');
const finishPhrases = new Set(['申请揭晓', '结束', '结束吧', '结束游戏', '结束本局', '查看汤底', '结束并查看汤底', '我想结束', '我要结束']);
const yesPhrases = new Set(['是', '是的', '好', '好的', '确认', '可以', '结束查看汤底']);
const noPhrases = new Set(['否', '不是', '不', '不用', '不要', '继续', '继续提问', '不结束']);
const hintPhrases = new Set(['申请提示', '提示', '给我提示', '给我一个提示', '请给我提示', '获取提示', '再给一个提示', '提示一下', '请提示一下', '我想要提示', '给点提示', '我要提示', '请给个提示']);
function hintLimitFor(story) {
  return Number.isInteger(story.turtleSoup.hintLimit) ? Math.max(0, Math.min(100, story.turtleSoup.hintLimit)) : 3;
}

export function createSoupChatHandler({ database, bearerUser, readJson, sendJson, answerQuestion, provideHint }) {
  database.exec(`CREATE TABLE IF NOT EXISTS story_soup_turns (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    story_id TEXT NOT NULL REFERENCES published_stories(id) ON DELETE CASCADE,
    story_version TEXT NOT NULL, request_id TEXT NOT NULL, question TEXT NOT NULL, answer TEXT NOT NULL, created_at TEXT NOT NULL,
    PRIMARY KEY(user_id, story_id, story_version, request_id));
    CREATE TABLE IF NOT EXISTS story_soup_sessions (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      story_id TEXT NOT NULL REFERENCES published_stories(id) ON DELETE CASCADE,
      id TEXT NOT NULL, version TEXT NOT NULL, snapshot TEXT NOT NULL, state TEXT NOT NULL,
      PRIMARY KEY(user_id,story_id));`);
  const getStory = database.prepare('SELECT data, updated_at FROM published_stories WHERE id = ?');
  const turns = database.prepare('SELECT story_version, request_id, question, answer, created_at FROM story_soup_turns WHERE user_id=? AND story_id=? ORDER BY created_at, rowid');
  const previous = database.prepare('SELECT story_version, request_id, question, answer, created_at FROM story_soup_turns WHERE user_id=? AND story_id=? AND story_version=? AND request_id=?');
  const clear = database.prepare('DELETE FROM story_soup_turns WHERE user_id=? AND story_id=?');
  const insert = database.prepare('INSERT INTO story_soup_turns VALUES (?,?,?,?,?,?,?)');
  const findSession = database.prepare('SELECT * FROM story_soup_sessions WHERE user_id=? AND story_id=?');
  const createSession = database.prepare('INSERT INTO story_soup_sessions VALUES (?,?,?,?,?,?)');
  const saveSession = database.prepare('UPDATE story_soup_sessions SET state=? WHERE user_id=? AND story_id=?');
  const clearSession = database.prepare('DELETE FROM story_soup_sessions WHERE user_id=? AND story_id=?');
  const pending = new Set();
  const messagesFor = turn => [
    { id: turn.story_version + ':' + turn.request_id + ':user', role: 'user', content: turn.question, created_at: turn.created_at },
    { id: turn.story_version + ':' + turn.request_id + ':host', role: 'assistant', content: safeAnswer(turn.answer), created_at: turn.created_at },
  ];
  function sessionFor(userId, storyId, row) {
    let session = findSession.get(userId, storyId);
    if (!session) {
      const state = { status: 'active', matched: [], offerPending: false, declined: false, endedAt: null, hintsUsed: 0, hintIds: [] };
      createSession.run(userId, storyId, randomUUID(), row.updated_at, row.data, JSON.stringify(state));
      session = findSession.get(userId, storyId);
    }
    const state = JSON.parse(session.state);
    // Existing runs predate hints; each player's counter starts at zero.
    if (!Number.isInteger(state.hintsUsed) || state.hintsUsed < 0) state.hintsUsed = 0;
    if (!Array.isArray(state.hintIds)) state.hintIds = [];
    return { ...session, story: JSON.parse(session.snapshot), state };
  }
  function publicProgress(session) {
    const { state, story } = session;
    return { sessionId: session.id, status: state.status, offerPending: state.offerPending, endedAt: state.endedAt,
      surface: story.turtleSoup.surface, hostName: resolveSoupHost(story).name,
      hintLimit: hintLimitFor(story), hintsUsed: state.hintsUsed, hintsRemaining: Math.max(0, hintLimitFor(story) - state.hintsUsed),
      ...(state.status === 'passed' || state.status === 'revealed' ? { base: story.turtleSoup.base } : {}) };
  }
  return async function soupChat(request, response, storyId) {
    const user = bearerUser(request);
    if (!user) return sendJson(response, 401, { error: '请先登录。' });
    response.setHeader('Cache-Control', 'no-store');
    const row = getStory.get(storyId);
    if (!row) return sendJson(response, 404, { error: '作品不存在或已被移除。' });
    const published = JSON.parse(row.data);
    if (published.gameType !== 'turtleSoup' || !published.turtleSoup?.base) return sendJson(response, 400, { error: '此作品不是可提问的海龟汤。' });
    const key = user.id + ':' + storyId;
    const history = () => turns.all(user.id, storyId);
    let session = sessionFor(user.id, storyId, row);
    if (request.method === 'GET') return sendJson(response, 200, { messages: history().flatMap(messagesFor), progress: publicProgress(session) });
    if (request.method === 'DELETE') {
      if (pending.has(key)) return sendJson(response, 409, { error: '主持人正在回复，请等待回复结束后重置。' });
      database.exec('BEGIN IMMEDIATE');
      try {
        clear.run(user.id, storyId); clearSession.run(user.id, storyId);
        session = sessionFor(user.id, storyId, row);
        database.exec('COMMIT');
      } catch (error) { database.exec('ROLLBACK'); throw error; }
      return sendJson(response, 200, { messages: [], progress: publicProgress(session) });
    }
    let content, requestId, action, sessionId;
    try {
      const body = await readJson(request);
      content = typeof body.content === 'string' ? body.content.trim() : '';
      requestId = body.requestId; action = body.action || 'question'; sessionId = body.sessionId;
      if (!['question', 'solution', 'finish', 'continue', 'hint'].includes(action) || !content || content.length > 6000 || typeof requestId !== 'string' || !/^[\w-]{1,100}$/.test(requestId)) throw new Error();
      if (['question', 'solution'].includes(action) && hintPhrases.has(intent(content))) action = 'hint';
      if (['question', 'solution'].includes(action) && intent(content) === '申请揭晓') action = 'finish';
    } catch { return sendJson(response, 400, { error: '请输入1至6000字的提问或完整推理。' }); }
    if (sessionId !== undefined && sessionId !== session.id) return sendJson(response, 409, { error: '本局已重置，请重新进入故事后继续。' });
    const cached = previous.get(user.id, storyId, session.version, requestId);
    if (cached) return sendJson(response, 200, { messages: messagesFor(cached), progress: publicProgress(session) });
    if (session.state.status !== 'active') return sendJson(response, 409, { error: '本局已结束，重置后可以重新开始。' });
    if (published.turtleSoup.status === 'completed') return sendJson(response, 409, { error: '此海龟汤已结束，暂不能继续提问。' });
    if (pending.has(key)) return sendJson(response, 409, { error: '主持人正在回复，请稍候。' });
    if (action === 'hint' && session.state.hintsUsed >= hintLimitFor(session.story)) return sendJson(response, 409, { error: '本局提示次数已用完，仍可继续提问。', progress: publicProgress(session) });
    pending.add(key);
    try {
      const state = { ...session.state, matched: [...session.state.matched] };
      const command = intent(content);
      let answer;
      if (action === 'hint') {
        if (!provideHint) throw new Error('Hint provider not configured');
        const currentHistory = history().filter(turn => turn.story_version === session.version).slice(-100).flatMap(messagesFor);
        const context = { story: session.story, history: currentHistory, matched: state.matched, hintsUsed: state.hintsUsed, hintIds: state.hintIds };
        const hint = validateHintChoice(await provideHint(context), context);
        answer = hintMessage(hint);
        state.hintsUsed++; state.hintIds = [...state.hintIds, hint.id];
      } else if (action === 'finish' || (action === 'question' && (finishPhrases.has(command) || (state.offerPending && yesPhrases.has(command))))) {
        state.status = 'revealed'; state.offerPending = false; state.endedAt = new Date().toISOString(); answer = soupNotices.revealed;
      } else if (action === 'continue' || (action === 'question' && state.offerPending && noPhrases.has(command))) {
        state.offerPending = false; state.declined = true; answer = soupNotices.continue;
      } else {
        const currentHistory = history().filter(turn => turn.story_version === session.version).slice(-100).flatMap(messagesFor);
        const context = { story: session.story, history: currentHistory, question: content, mode: action };
        const raw = await answerQuestion(context);
        if (typeof raw === 'string') {
          // Simple verdict providers can never grant a pass.
          answer = action === 'solution' ? soupNotices.incomplete : normalizeSoupReply(raw);
        } else {
          const result = validateSoupAssessment(raw, context);
          if (result.kind === 'solution') {
            const allPoints = (session.story.turtleSoup.keyPoints || []).every((_, index) => result.matched.includes(index));
            if (result.complete && !result.contradiction && allPoints) {
              state.status = 'passed'; state.offerPending = false; state.endedAt = new Date().toISOString(); state.matched = result.matched; answer = soupNotices.passed;
            } else answer = result.contradiction ? soupNotices.contradiction : soupNotices.incomplete;
          } else {
            const supported = !result.contradiction && ['是', '是也不是'].includes(result.reply);
            const newMatch = supported && result.matched.some(index => !state.matched.includes(index));
            if (supported) state.matched = [...new Set([...state.matched, ...result.matched])];
            answer = result.reply;
            if (newMatch && !state.declined && !state.offerPending) {
              state.offerPending = true; answer += '\n\n' + soupNotices.offer;
            }
          }
        }
      }
      const createdAt = new Date().toISOString();
      database.exec('BEGIN IMMEDIATE');
      try {
        insert.run(user.id, storyId, session.version, requestId, content, answer, createdAt);
        saveSession.run(JSON.stringify(state), user.id, storyId);
        database.exec('COMMIT');
      } catch (error) { database.exec('ROLLBACK'); throw error; }
      session.state = state;
      return sendJson(response, 200, { messages: messagesFor({ story_version: session.version, request_id: requestId, question: content, answer, created_at: createdAt }), progress: publicProgress(session) });
    } catch { return sendJson(response, 502, { error: action === 'hint' ? '暂时未能获得新的提示，本次未扣次数，请稍后再试或继续提问。' : '主持人暂时无法判断，请稍后重试。你的输入仍保留在输入框中。' }); }
    finally { pending.delete(key); }
  };
}
