import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { webcrypto } from 'node:crypto';

function ui(failTurn = false, browserCrypto = webcrypto) {
  const ids = { exports: {}, crypto: browserCrypto };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../app/request-id.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, ids);
  const slots = [], calls = []; let cursor = 0, effects = [], tree;
  let stored = null;
  const identity = { id: 'visitor', name: '访客', description: '公开身份' };
  function initial() { return { id: 'session', title: '故事', identity, storyVersion: '2026-10-28T00:00:00Z', sceneIndex: 0, sceneCount: 2, revision: 0, status: 'active', updatedAt: '2026-10-28T00:00:00Z', scene: { title: '场景一', opening: '公开开场', objective: '和守卫交流', cast: ['守卫'], conditionMet: false, turns: 0, requiredTurns: 1, selectedChoice: '', choices: [] }, messages: [{ id: 'opening', sceneIndex: 0, kind: 'narrator', speaker: '旁白', content: '公开开场' }], clues: [], unlockedScenes: [{ index: 0, title: '场景一' }] }; }
  const react = {
    useRef(value) { const index = cursor++; if (!(index in slots)) slots[index] = { current: value }; return slots[index]; },
    useState(value) { const index = cursor++; if (!(index in slots)) slots[index] = value; return [slots[index], next => { slots[index] = typeof next === 'function' ? next(slots[index]) : next; }]; },
    useEffect(effect, deps) { const index = cursor++; if (!slots[index] || deps.some((value, i) => value !== slots[index][i])) effects.push(effect); slots[index] = deps; },
  };
  const jsx = (type, props) => ({ type, props });
  const context = { exports: {}, Error, crypto: webcrypto, AbortController, setTimeout, clearTimeout, localStorage: { getItem: () => 'test-token' },
    require: name => name === './request-id' ? ids.exports : name === 'react' ? react : name === './api-config' ? { API_BASE_URL: 'http://test' } : { jsx, jsxs: jsx },
    fetch: async (url, options) => {
      calls.push({ url, options });
      if (options.method !== 'POST') return { ok: true, json: async () => ({ identities: [identity], session: stored, sessions: [] }) };
      const payload = JSON.parse(options.body);
      if (payload.action === 'turn' && failTurn) return { ok: false, json: async () => ({ error: '角色暂时无法回应' }) };
      if (payload.action === 'start' || payload.action === 'restart') stored = initial();
      if (payload.action === 'turn') stored = { ...stored, revision: stored.revision + 1, scene: { ...stored.scene, conditionMet: true, turns: 1 }, messages: [...stored.messages, { id: 'player', sceneIndex: 0, kind: 'player', speaker: '访客', content: payload.content }, { id: 'npc', sceneIndex: 0, kind: 'character', speaker: '守卫', content: '你好。' }] };
      return { ok: true, json: async () => ({ session: structuredClone(stored) }) };
    },
  };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../app/roleplay-game.tsx', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, context);
  function render() { cursor = 0; tree = context.exports.default({ storyId: 'story', userId: 'player' }); const pending = effects; effects = []; pending.forEach(effect => effect()); }
  function nodes(node = tree) { if (!node || typeof node !== 'object') return []; if (Array.isArray(node)) return node.filter(item => item !== undefined).flatMap(nodes); return [node, ...nodes(node.props?.children ?? null)]; }
  const button = label => nodes().find(node => node.type === 'button' && node.props.children === label);
  render();
  return { calls, flush: async () => { await new Promise(resolve => setImmediate(resolve)); render(); render(); },
    chooseIdentity: () => { nodes().find(node => node.type === 'input' && node.props.type === 'radio').props.onChange(); render(); },
    click: label => { const selected = button(label); assert.equal(!!selected.props.disabled, false); selected.props.onClick(); render(); },
    disabled: label => !!button(label).props.disabled,
    input: value => { nodes().find(node => node.type === 'textarea').props.onChange({ target: { value } }); render(); },
    value: () => nodes().find(node => node.type === 'textarea')?.props.value,
    send: () => { nodes().find(node => node.type === 'form').props.onSubmit({ preventDefault() {} }); render(); },
    messages: () => nodes().filter(node => node.type === 'article').length,
  };
}

test('UI requires an identity, gates next chapter, sends only player input and preserves failures', async () => {
  const page = ui(); await page.flush(); assert.equal(page.disabled('进入开场'), true);
  page.chooseIdentity(); page.click('进入开场'); await page.flush();
  assert.equal(page.disabled('进入下一章'), true);
  page.input('你好'); page.send(); await page.flush();
  assert.equal(page.value(), ''); assert.equal(page.disabled('进入下一章'), false); assert.equal(page.messages(), 3);
  const request = page.calls.filter(call => call.options.method === 'POST').at(-1);
  const body = JSON.parse(request.options.body);
  assert.equal(body.mode, 'speech'); assert.equal(body.content, '你好');
  assert.equal(body.sceneIndex, undefined); assert.equal(body.snapshot, undefined);
  const failed = ui(true); await failed.flush(); failed.chooseIdentity(); failed.click('进入开场'); await failed.flush();
  failed.input('保留的行动'); failed.send(); await failed.flush();
  assert.equal(failed.value(), '保留的行动'); assert.equal(failed.messages(), 1);
});

test('LAN HTTP without randomUUID can enter a scene and send an action', async () => {
  const page = ui(false, { getRandomValues: array => webcrypto.getRandomValues(array) });
  await page.flush(); page.chooseIdentity(); page.click('进入开场'); await page.flush();
  page.input('你好'); page.send(); await page.flush();
  assert.equal(page.messages(), 3); assert.equal(page.value(), '');
  const posts = page.calls.filter(call => call.options.method === 'POST');
  assert.equal(posts.length, 2);
  assert.notEqual(JSON.parse(posts[0].options.body).requestId, JSON.parse(posts[1].options.body).requestId);
});
