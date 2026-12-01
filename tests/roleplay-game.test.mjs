import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createStoryHandlers } from '../backend/stories.mjs';
import { createRoleplayHandler } from '../backend/roleplay-game.mjs';
import { safeRoleplayReply, callRoleplayHost } from '../backend/roleplay-host.mjs';
import fs from 'node:fs';
import vm from 'node:vm';

function definition() {
  return { draftId: 'story-local', data: { title: '互动故事', genre: '奇幻', summary: '公开简介', storyLength: 'long', gameType: 'roleplay',
    playerIdentities: [{ id: 'visitor', name: '访客', description: '公开身份介绍' }], endingTitle: '最终标题', endingText: '绝密最终结局',
    customCharacters: [{ id: 'npc', name: '守卫', description: '秘密身份：他是隐藏的王子，必须保护城门，不能展示身份设定原文。' }],
    chapters: [{ title: '城门', content: '第一场私密剧本', scene: { opening: '你来到城门。', objective: '询问守卫', completionType: 'turns', minTurns: 1, choices: [{ id: 'search', label: '检查地面', result: '你发现脚印。', clue: '地面有脚印', endingTitle: '', endingText: '' }] } },
      { title: '未来章节标题', content: '未解锁秘密剧本', scene: { opening: '你进入城内。', objective: '提及钥匙', completionType: 'keyword', keyword: '钥匙', minTurns: 1, choices: [] } }] } };
}
async function fixture(respond = async () => ({ narration: '守卫转向你。', replies: [{ speaker: '守卫', text: '你来这里做什么？' }] })) {
  const database = new DatabaseSync(':memory:');
  database.exec("PRAGMA foreign_keys=ON; CREATE TABLE users(id TEXT PRIMARY KEY,display_name TEXT); INSERT INTO users VALUES ('author','作者'),('player','玩家'),('other','其他玩家');");
  const deps = { database, bearerUser: req => req.user, readJson: async req => req.body, sendJson: (_, status, body) => ({ status, body }) };
  const stories = createStoryHandlers(deps), response = { setHeader() {} };
  const publish = body => stories({ method: 'POST', user: { id: 'author' }, body }, response);
  const storyId = (await publish(definition())).body.story.id;
  const engine = createRoleplayHandler({ ...deps, respond }); let counter = 0;
  const request = (method, body, user = 'player') => engine({ method, body, user: user ? { id: user } : null }, response, storyId);
  const act = (session, action, extra = {}) => request('POST', { action, sessionId: session.id, revision: session.revision, requestId: 'request-' + ++counter, ...extra });
  return { database, storyId, request, act, publish, publicDetail: user => stories({ method: 'GET', user: { id: user } }, response, storyId) };
}

test('full loop enforces identity selection, scene gating, actor context, endings and saved progress', async () => {
  const contexts = [];
  const f = await fixture(async context => { contexts.push(context); return { narration: '守卫转向你。', replies: [{ speaker: '守卫', text: '你来这里做什么？' }], conditionMet: true, nextChapter: 999 }; });
  try {
    assert.equal((await f.request('GET', null, null)).status, 401);
    assert.equal((await f.request('POST', { action: 'start', identityId: 'forged' })).status, 400);
    let session = (await f.request('POST', { action: 'start', identityId: 'visitor' })).body.session;
    assert.equal(session.identity.name, '访客');
    assert.doesNotMatch(JSON.stringify(session), /秘密身份|私密剧本|未解锁秘密|未来章节|绝密最终/);
    assert.equal((await f.act(session, 'advance')).status, 409);
    assert.equal((await f.act(session, 'choice', { choiceId: 'future-choice' })).status, 400);
    session = (await f.act(session, 'choice', { choiceId: 'search' })).body.session;
    assert.deepEqual(session.clues, ['地面有脚印']);
    session = (await f.act(session, 'turn', { mode: 'speech', content: '请问我能进去吗？' })).body.session;
    assert.equal(session.scene.conditionMet, true); assert.equal(session.sceneIndex, 0);
    assert.equal(contexts[0].characters[0].name, '守卫');
    assert.doesNotMatch(JSON.stringify(contexts[0]), /未解锁秘密剧本|未来章节标题|绝密最终结局/);
    session = (await f.act(session, 'advance')).body.session;
    assert.equal(session.sceneIndex, 1); assert.equal(session.unlockedScenes.length, 2);
    assert.equal((await f.act(session, 'advance')).status, 409);
    session = (await f.act(session, 'turn', { mode: 'action', content: '寻找钥匙' })).body.session;
    assert.equal(session.scene.conditionMet, true);
    session = (await f.act(session, 'advance')).body.session;
    assert.equal(session.status, 'completed'); assert.equal(session.ending.text, '绝密最终结局');
    assert.equal((await f.request('GET')).body.session.id, session.id);
    assert.equal((await f.act(session, 'turn', { mode: 'speech', content: '继续' })).status, 409);
    assert.equal((await f.request('POST', { action: 'load', sessionId: session.id }, 'other')).status, 404);
    assert.equal((await f.request('GET', null, 'other')).body.session, null);
  } finally { f.database.close(); }
});

test('sessions freeze publication versions; restarting preserves old records and branch endings are gated by choices', async () => {
  const f = await fixture();
  try {
    const original = (await f.request('POST', { action: 'start', identityId: 'visitor' })).body.session;
    const revised = definition(); revised.data.title = '新版本'; revised.data.chapters[0].scene.opening = '新开场';
    revised.data.chapters[0].scene.completionType = 'choice';
    revised.data.chapters[0].scene.choices[0].endingTitle = '提前结局'; revised.data.chapters[0].scene.choices[0].endingText = '分支隐藏真相';
    await f.publish(revised);
    assert.equal((await f.request('GET')).body.session.title, '互动故事');
    assert.equal((await f.request('POST', { action: 'start', identityId: 'visitor' })).status, 409);
    let restarted = (await f.request('POST', { action: 'restart', identityId: 'visitor' })).body.session;
    assert.equal(restarted.title, '新版本'); assert.equal(restarted.scene.opening, '新开场');
    assert.doesNotMatch(JSON.stringify(restarted), /分支隐藏真相/);
    assert.equal((await f.act(restarted, 'advance')).status, 409);
    restarted = (await f.act(restarted, 'choice', { choiceId: 'search' })).body.session;
    assert.equal(restarted.status, 'completed'); assert.equal(restarted.ending.text, '分支隐藏真相');
    assert.equal((await f.request('GET')).body.sessions.length, 2);
    assert.equal((await f.request('POST', { action: 'load', sessionId: original.id })).body.session.scene.opening, '你来到城门。');
  } finally { f.database.close(); }
});

test('failed or invalid actor replies do not change progress; retries are idempotent and revisions protected', async () => {
  let calls = 0;
  const f = await fixture(async () => { calls++; if (calls === 1) throw new Error('secret error'); return { narration: '守卫点头。', replies: [] }; });
  try {
    const first = (await f.request('POST', { action: 'start', identityId: 'visitor' })).body.session;
    const payload = { action: 'turn', sessionId: first.id, revision: 0, requestId: 'stable', mode: 'speech', content: '你好' };
    const failed = await f.request('POST', payload); assert.equal(failed.status, 502); assert.doesNotMatch(JSON.stringify(failed), /secret error/);
    assert.equal((await f.request('GET')).body.session.revision, 0);
    const success = await f.request('POST', payload); assert.equal(success.status, 200);
    assert.equal((await f.request('POST', payload)).status, 200); assert.equal(calls, 2);
    assert.equal((await f.request('POST', { ...payload, requestId: 'stale' })).status, 409);
    assert.throws(() => safeRoleplayReply({ narration: '叙述', replies: [{ speaker: '未来角色', text: '剧透' }] }, [{ name: '守卫', traits: '' }]));
  } finally { f.database.close(); }
});

test('public story APIs no longer expose current scripts, future chapters or completion rules', async () => {
  const f = await fixture();
  try {
    const publicStory = (await f.publicDetail('player')).body.story;
    assert.deepEqual(publicStory.chapters, []);
    assert.equal(publicStory.playerIdentities[0].description, '公开身份介绍');
    assert.doesNotMatch(JSON.stringify(publicStory), /第一场私密|未解锁秘密|未来章节|绝密最终/);
    assert.match(JSON.stringify((await f.publicDetail('author')).body), /第一场私密/);
  } finally { f.database.close(); }
});

test('provider prompt contains current scene only and structured replies are validated separately from progression', async () => {
  const generated = await callRoleplayHost({ endpoint: 'http://model.test', model: 'configured', apiKey: 'test-key', context: { identity: { name: '访客' }, chapter: { content: '当前私密剧情', scene: { opening: '公开开场', objective: '目标', choices: [{ result: '未选择的秘密结果', endingText: '未触发的私密结局' }] } }, futureChapters: '未来章节的秘密', characters: [{ name: '守卫', traits: '谨慎' }], clues: [], history: [], mode: 'speech', content: '你好' }, fetchImpl: async (_, options) => {
    const body = JSON.parse(options.body); assert.equal(body.model, 'configured'); assert.match(body.messages[1].content, /当前私密剧情/);
    assert.equal(options.headers.Authorization, 'Bearer test-key');
    assert.doesNotMatch(options.body, /未选择的秘密结果|未触发的私密结局|未来章节的秘密/);
    return { ok: true, json: async () => ({ choices: [{ message: { content: '{"narration":"守卫看向你。","replies":[]}' } }] }) };
  } });
  assert.equal(generated.narration, '守卫看向你。');
});

test('server connects roleplay to the configured provider only through its server-side adapter', async () => {
  const source = fs.readFileSync(new URL('../backend/server.mjs', import.meta.url), 'utf8');
  let dependencies, received;
  const context = { database: {}, bearerUser() {}, readJson() {}, sendJson() {}, endpoint: 'http://configured.test', model: 'configured-model', process: { env: { DEEPSEEK_API_KEY: 'server-only-key' } },
    createRoleplayHandler: options => { dependencies = options; return {}; }, callRoleplayHost: options => { received = options; return Promise.resolve({ narration: '回应', replies: [] }); } };
  vm.runInNewContext(source.slice(source.indexOf('const roleplayGame ='), source.indexOf('const soupChat =')), context);
  const scene = { content: '玩家互动' };
  await dependencies.respond(scene);
  assert.equal(received.context, scene);
  assert.equal(received.apiKey, 'server-only-key');
  assert.equal(received.model, 'configured-model');
  assert.equal(received.endpoint, 'http://configured.test');
});

test('without external AI authorization a turn fails explicitly without changing saved progress', async () => {
  const f = await fixture(null);
  try {
    const session = (await f.request('POST', { action: 'start', identityId: 'visitor' })).body.session;
    assert.equal((await f.act(session, 'turn', { mode: 'speech', content: '你好' })).status, 503);
    const restored = (await f.request('GET')).body.session;
    assert.equal(restored.revision, 0); assert.equal(restored.messages.length, 1);
  } finally { f.database.close(); }
});
