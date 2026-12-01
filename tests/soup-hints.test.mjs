import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createStoryHandlers } from '../backend/stories.mjs';
import { createSoupChatHandler } from '../backend/soup-chat.mjs';
import { callSoupHint, soupHints, hintCandidates, hintMessage } from '../backend/soup-hints.mjs';

async function fixture(t, { limit = 3, provideHint = async c => ({ hintId: hintCandidates(c.hintsUsed, c.hintIds)[0].id }) } = {}) {
  const database = new DatabaseSync(':memory:'); t.after(() => database.close());
  database.exec("PRAGMA foreign_keys=ON; CREATE TABLE users(id TEXT PRIMARY KEY, display_name TEXT); INSERT INTO users VALUES ('author','作者'),('a','甲'),('b','乙');");
  const deps = { database, bearerUser: r => r.user, readJson: async r => r.body, sendJson: (_, status, body) => ({ status, body }) };
  const publish = createStoryHandlers(deps), response = { setHeader() {} };
  const data = { title: '测试谜题', genre: '悬疑', summary: '', gameType: 'turtleSoup', turtleSoup: { surface: '公开谜面', base: '私密的完整答案不得提前展示', keyPoints: ['秘密关键点'], difficulty: 'easy', hintLimit: limit, hintsUsed: 0, status: 'not_started' } };
  const storyId = (await publish({ method: 'POST', user: { id: 'author' }, body: { draftId: 'one', data } }, response)).body.story.id;
  const otherId = (await publish({ method: 'POST', user: { id: 'author' }, body: { draftId: 'two', data } }, response)).body.story.id;
  let calls = 0;
  const handler = createSoupChatHandler({ ...deps, answerQuestion: async () => '是', provideHint: async c => { calls++; return provideHint(c); } });
  const request = (method, body, user = 'a', id = storyId) => handler({ method, body, user: user ? { id: user } : null }, response, id);
  return { database, deps, request, storyId, otherId, calls: () => calls };
}
const hint = (id, extra = {}) => ({ content: '给我提示', action: 'hint', requestId: id, ...extra });

test('application commands work in both input modes without incidental mentions revealing the answer', async t => {
  for (const action of ['question', 'solution']) {
    const f = await fixture(t);
    const hintResult = await f.request('POST', { content: '申请提示！', action, requestId: 'hint' });
    assert.equal(hintResult.status, 200);
    assert.equal(hintResult.body.progress.hintsUsed, 1);
    assert.equal(hintResult.body.progress.base, undefined);
    const ordinary = await f.request('POST', { content: '我不想申请揭晓', action: 'question', requestId: 'ordinary' });
    assert.equal(ordinary.body.progress.status, 'active');
    const reveal = await f.request('POST', { content: '申请揭晓。', action, requestId: 'reveal' });
    assert.equal(reveal.status, 200);
    assert.equal(reveal.body.progress.status, 'revealed');
    assert.equal(reveal.body.progress.base, '私密的完整答案不得提前展示');
    assert.equal(f.calls(), 1);
  }
});

test('hints deepen, save as messages, deduct only once and stay scoped to player/story', async t => {
  const seen = [];
  const f = await fixture(t, { provideHint: async c => { seen.push(c); return { hintId: hintCandidates(c.hintsUsed, c.hintIds)[0].id, text: c.story.turtleSoup.base }; } });
  const initial = (await f.request('GET')).body;
  assert.equal(initial.progress.hintsRemaining, 3);
  const first = await f.request('POST', hint('one', { hintsUsed: -100, hintLimit: 999, hintId: 'injected', userId: 'b' }));
  assert.equal(first.status, 200); assert.equal(first.body.progress.hintsUsed, 1); assert.equal(first.body.progress.hintsRemaining, 2);
  assert.equal(first.body.messages[1].content, hintMessage(soupHints[0]));
  assert.doesNotMatch(JSON.stringify(first.body), /私密的完整答案|秘密关键点|hintIds/);
  const retry = await f.request('POST', hint('one'));
  assert.deepEqual(retry.body, first.body); assert.equal(f.calls(), 1);
  const second = await f.request('POST', hint('two'));
  assert.equal(second.body.messages[1].content, hintMessage(soupHints[1]));
  assert.equal(seen[1].history.at(-1).content, first.body.messages[1].content);
  const restored = createSoupChatHandler({ ...f.deps, answerQuestion: async () => '是' });
  const read = await restored({ method: 'GET', user: { id: 'a' } }, { setHeader() {} }, f.storyId);
  assert.equal(read.body.progress.hintsUsed, 2); assert.equal(read.body.messages.length, 4);
  assert.equal((await f.request('GET', undefined, 'b')).body.progress.hintsUsed, 0);
  assert.equal((await f.request('GET', undefined, 'a', f.otherId)).body.progress.hintsUsed, 0);
});

test('zero/exhausted allowance cannot be bypassed by typing; ordinary questions remain available', async t => {
  const f = await fixture(t, { limit: 1 });
  assert.equal((await f.request('POST', { content: '给我提示！', requestId: 'one' })).status, 200);
  const exhausted = await f.request('POST', { content: '请给我提示', requestId: 'two', hintsUsed: 0 });
  assert.equal(exhausted.status, 409); assert.match(exhausted.body.error, /提示次数已用完/); assert.equal(f.calls(), 1);
  assert.equal(exhausted.body.progress.hintsRemaining, 0);
  assert.equal((await f.request('POST', { content: '他是人吗？', requestId: 'ask' })).status, 200);
  assert.equal((await f.request('POST', { content: '不要给我提示', requestId: 'no-hint' })).status, 200);
  assert.equal(f.calls(), 1);
  const zero = await fixture(t, { limit: 0 });
  assert.equal((await zero.request('POST', hint('blocked'))).status, 409); assert.equal(zero.calls(), 0);
});

test('provider failures, unknown/repeated directions never spend quota or save fabricated hints', async t => {
  let kind = 'failure';
  const f = await fixture(t, { provideHint: async () => {
    if (kind === 'failure') throw new Error('private provider failure');
    return { hintId: kind === 'valid' ? 'cause-1' : kind === 'repeat' ? 'cause-1' : '直接泄底', text: '私密的完整答案不得提前展示' };
  } });
  for (const value of ['failure', 'invalid']) {
    kind = value;
    const result = await f.request('POST', hint('retry'));
    assert.equal(result.status, 502); assert.match(result.body.error, /未扣次数/);
    const saved = (await f.request('GET')).body;
    assert.equal(saved.progress.hintsUsed, 0); assert.equal(saved.messages.length, 0);
  }
  kind = 'valid'; assert.equal((await f.request('POST', hint('retry'))).status, 200);
  kind = 'repeat'; assert.equal((await f.request('POST', hint('new'))).status, 502);
  assert.equal((await f.request('GET')).body.progress.hintsUsed, 1);
});

test('in-flight hints block duplicate calls/reset; reset clears hint quota and stale-session retries', async t => {
  let complete;
  const f = await fixture(t, { provideHint: () => new Promise(resolve => { complete = resolve; }) });
  const progress = (await f.request('GET')).body.progress;
  const pending = f.request('POST', hint('one'));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal((await f.request('POST', hint('two'))).status, 409);
  assert.equal((await f.request('DELETE')).status, 409);
  complete({ hintId: 'cause-1' }); await pending;
  const reset = (await f.request('DELETE')).body;
  assert.equal(reset.progress.hintsUsed, 0); assert.equal(reset.progress.hintsRemaining, 3); assert.equal(reset.messages.length, 0);
  assert.equal((await f.request('POST', hint('stale', { sessionId: progress.sessionId }))).status, 409);
  assert.equal(f.calls(), 1);
});

test('finished runs and unauthenticated requests cannot acquire hints', async t => {
  const f = await fixture(t);
  assert.equal((await f.request('POST', hint('anonymous'), null)).status, 401);
  await f.request('POST', { content: '结束', requestId: 'end' });
  assert.equal((await f.request('POST', hint('closed'))).status, 409); assert.equal(f.calls(), 0);
});

test('legacy sessions start personal counters at zero and preserve their existing game state', async t => {
  const f = await fixture(t); await f.request('GET');
  const row = f.database.prepare('SELECT state,snapshot FROM story_soup_sessions WHERE user_id=? AND story_id=?').get('a', f.storyId);
  const state = JSON.parse(row.state); delete state.hintsUsed; delete state.hintIds; state.declined = true;
  const snapshot = JSON.parse(row.snapshot); snapshot.turtleSoup.hintsUsed = 2;
  f.database.prepare('UPDATE story_soup_sessions SET state=?,snapshot=? WHERE user_id=? AND story_id=?').run(JSON.stringify(state), JSON.stringify(snapshot), 'a', f.storyId);
  assert.equal((await f.request('GET')).body.progress.hintsRemaining, 3);
  await f.request('POST', hint('one'));
  assert.equal(JSON.parse(f.database.prepare('SELECT state FROM story_soup_sessions WHERE user_id=? AND story_id=?').get('a', f.storyId).state).declined, true);
});

test('provider chooses only safe server-owned directions with private progress context', async () => {
  const context = { story: { turtleSoup: { surface: '谜面', base: '秘密汤底', keyPoints: ['私密要点'] } }, history: [{ role: 'user', content: '已经猜过的问题' }], matched: [0], hintsUsed: 1, hintIds: ['cause-1'] };
  const result = await callSoupHint({ ...context, endpoint: 'http://model.test', model: 'configured', apiKey: 'test', fetchImpl: async (url, options) => {
    assert.equal(url, 'http://model.test');
    const body = JSON.parse(options.body), data = JSON.parse(body.messages[1].content);
    assert.equal(data.base, '秘密汤底'); assert.deepEqual(data.matched, [0]);
    assert.ok(data.candidates.every(item => item.level === 2));
    return { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ hintId: 'cause-2', text: '秘密汤底' }) } }] }) };
  } });
  assert.equal(result.hintId, 'cause-2');
});
