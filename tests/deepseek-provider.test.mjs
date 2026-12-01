import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';

const source = fs.readFileSync(new URL('../backend/server.mjs', import.meta.url), 'utf8');
function setup(key = 'test-deepseek-key', failure = false) {
  const calls = [];
  const context = vm.createContext({
    process: { env: { DEEPSEEK_API_KEY: key, SILICONFLOW_API_KEY: 'old-key-never-use' } },
    readJson: async request => request.body,
    bearerUser: request => request.user,
    sendJson: (_response, status, body) => ({ status, body }),
    savedRoleForUser: role => role,
    officialCharacterContext: async () => '',
    characterRoleInstruction: () => 'Saved character instruction',
    immutableRoleDefinitionRule: 'Preserve role identity',
    stripCharacterNamePrefix: value => value,
    AbortController, AbortSignal, crypto, characterResearchCache: new Map(),
    fetch: async (url, options) => {
      calls.push({ url, options, body: JSON.parse(options.body) });
      return { ok: !failure, status: failure ? 402 : 200,
        json: async () => failure ? { error: { message: 'Insufficient Balance' } } : { choices: [{ message: { content: '测试角色回复或档案' } }] } };
    },
  });
  vm.runInContext(source.slice(source.indexOf('const endpoint ='), source.indexOf('//const allowedOrigin')), context);
  vm.runInContext(source.slice(source.indexOf('async function handleChat('), source.indexOf('async function readReferenceLink(')), context);
  vm.runInContext(source.slice(source.indexOf('async function researchCharacter('), source.indexOf('async function handleCharacterSearch(')), context);
  const response = { once() {}, writableEnded: false };
  const request = { user: { id: 'test-user' }, once() {}, body: { role: { id: 'role', name: '测试角色', mode: 'existing' }, messages: [{ role: 'user', content: '你好' }] } };
  const research = { user: request.user, body: { name: '测试角色', sourceCategory: '游戏', source: '测试作品', referenceText: '测试角色的可靠资料' } };
  return { calls, chat: () => context.handleChat(request, response), research: () => context.researchCharacter(research, response) };
}

test('chat and research use the official DeepSeek endpoint, model and new credential', async () => {
  const api = setup();
  assert.equal((await api.chat()).status, 200);
  assert.equal((await api.research()).status, 200);
  assert.equal(api.calls.length, 2);
  for (const call of api.calls) {
    assert.equal(call.url, 'https://api.deepseek.com/chat/completions');
    assert.equal(call.body.model, 'deepseek-flash');
    assert.equal(call.body.thinking.type, 'disabled');
    assert.equal(call.body.stream, false);
    assert.equal(call.options.headers.Authorization, 'Bearer test-deepseek-key');
    assert.equal(call.body.messages[0].role, 'system');
  }
  assert.equal(api.calls[0].body.max_tokens, 1200);
  assert.equal(api.calls[1].body.max_tokens, 1400);
});

test('missing DeepSeek key never falls back to sending the old provider key', async () => {
  const api = setup('');
  assert.match((await api.chat()).body.content, /DEEPSEEK_API_KEY/);
  assert.match((await api.research()).body.error, /DEEPSEEK_API_KEY/);
  assert.equal(api.calls.length, 0);
});

test('nested official API error messages are recognized for both handlers', async () => {
  const api = setup('test-key', true);
  const chat = await api.chat();
  assert.equal(chat.status, 402);
  assert.equal(chat.body.content, 'Insufficient Balance');
  const research = await api.research();
  assert.equal(research.body.error, 'Insufficient Balance');
});
