import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { webcrypto } from 'node:crypto';

function chat(failPost = false, failReset = false, browserCrypto = webcrypto, server) {
  const ids = { exports: {}, crypto: browserCrypto };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../app/request-id.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, ids);
  const slots = [], calls = [];
  let cursor = 0, effects = [], tree;
  const react = {
    useState(initial) { const index = cursor++; if (!(index in slots)) slots[index] = initial; return [slots[index], value => { slots[index] = typeof value === 'function' ? value(slots[index]) : value; }]; },
    useRef(initial) { const index = cursor++; if (!(index in slots)) slots[index] = { current: initial }; return slots[index]; },
    useEffect(effect, deps) { const index = cursor++; if (!slots[index] || deps.some((value, i) => value !== slots[index][i])) effects.push(effect); slots[index] = deps; },
  };
  const jsx = (type, props) => ({ type, props });
  const context = { exports: {}, Error, AbortController, crypto: webcrypto, setTimeout, clearTimeout,
    localStorage: { getItem: () => 'test-session' },
    fetch: async (url, options) => {
      calls.push({ url, options });
      if (server) return { ok: true, json: async () => server(options) };
      if (options.method === 'DELETE') return { ok: !failReset, json: async () => failReset ? { error: '重置失败' } : { messages: [] } };
      if (options.method !== 'POST') return { ok: true, json: async () => ({ messages: [] }) };
      const { content, requestId } = JSON.parse(options.body);
      return { ok: !failPost, json: async () => failPost ? { error: '主持人暂时无法回复' } : { messages: [{ id: requestId + ':user', role: 'user', content, created_at: '2026-10-27T00:00:00Z' }, { id: requestId + ':host', role: 'assistant', content: '是', created_at: '2026-10-27T00:00:00Z' }] } };
    },
    require: name => name === './request-id' ? ids.exports : name === 'react' ? react : name === './api-config' ? { API_BASE_URL: 'http://test' } : { jsx, jsxs: jsx },
  };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../app/soup-game-chat.tsx', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, context);
  function render() { cursor = 0; tree = context.exports.default({ storyId: 'story-one', userId: 'reader', surface: '公开汤面', hostName: '汤汤', ended: false }); const pending = effects; effects = []; pending.forEach(effect => effect()); }
  function nodes(node = tree) {
    if (!node || typeof node !== 'object') return [];
    if (Array.isArray(node)) return node.filter(item => item !== undefined).flatMap(nodes);
    return [node, ...nodes(node.props?.children ?? null)];
  }
  const input = () => nodes().find(node => node.type === 'textarea');
  render();
  return { calls,
    flush: async () => { await new Promise(resolve => setImmediate(resolve)); render(); render(); },
    input: value => { input().props.onChange({ target: { value } }); render(); },
    value: () => input().props.value,
    send: () => { nodes().find(node => node.type === 'form').props.onSubmit({ preventDefault() {} }); render(); },
    reset: () => { nodes().find(node => node.props?.['aria-label'] === '重置当前故事问答记录').props.onClick(); render(); },
    hint: () => { nodes().find(node => node.props?.['aria-label'] === '获取提示').props.onClick(); render(); },
    hintDisabled: () => !!nodes().find(node => node.props?.['aria-label'] === '获取提示')?.props.disabled,
    hintCount: () => nodes().find(node => node.props?.['aria-label'] === '获取提示')?.props.children[1],
    click: label => { nodes().find(node => node.type === 'button' && node.props.children === label).props.onClick(); render(); },
    hasInput: () => !!input(),
    answer: () => nodes().find(node => node.props?.['aria-label'] === '汤底答案')?.props.children.find(node => node.type === 'p')?.props.children,
    key: (key, shiftKey = false, isComposing = false) => { input().props.onKeyDown({ key, shiftKey, nativeEvent: { isComposing }, preventDefault() {} }); render(); },
    opening: () => nodes().filter(node => node.props?.['aria-label'] === '主持人开场白').map(node => node.props.children[1].props.children),
    messages: () => nodes().filter(node => node.type === 'article' && node.props?.['aria-label'] !== '主持人开场白').map(node => node.props.children.find?.(child => child?.type === 'p')?.props.children),
    regions: () => nodes().filter(node => node.props?.['aria-label']).map(node => node.props['aria-label']),
  };
}

test('soup layout has top surface, chat log and bottom composer with real host responses', async () => {
  const page = chat(); await page.flush();
  assert.ok(page.regions().includes('汤面')); assert.ok(page.regions().includes('海龟汤聊天记录')); assert.ok(page.regions().includes('向主持人提问'));
  page.input('他是人吗？'); page.send(); page.send(); await page.flush();
  const requests = page.calls.filter(call => call.options.method === 'POST');
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, 'http://test/api/stories/story-one/messages');
  assert.equal(requests[0].options.headers.Authorization, 'Bearer test-session');
  assert.deepEqual(Object.keys(JSON.parse(requests[0].options.body)).sort(), ['action', 'content', 'requestId']);
  assert.equal(page.value(), '');
  assert.deepEqual(page.messages(), ['他是人吗？', '是']);
});

test('reset waits for authenticated server success and leaves history intact on failure', async () => {
  for (const fail of [false, true]) {
    const page = chat(false, fail); await page.flush();
    page.input('他是人吗？'); page.send(); await page.flush();
    page.reset(); page.reset();
    assert.equal(page.messages().length, 2);
    await page.flush();
    const deletes = page.calls.filter(call => call.options.method === 'DELETE');
    assert.equal(deletes.length, 1);
    assert.equal(deletes[0].url, 'http://test/api/stories/story-one/messages');
    assert.equal(deletes[0].options.headers.Authorization, 'Bearer test-session');
    assert.equal(page.messages().length, fail ? 2 : 0);
  }
});

test('failed messages stay editable and retries reuse their id; IME and Shift+Enter do not send', async () => {
  const page = chat(true); await page.flush(); page.input('他是人吗？');
  page.key('Enter', true); page.key('Enter', false, true);
  assert.equal(page.calls.filter(call => call.options.method === 'POST').length, 0);
  page.key('Enter'); await page.flush();
  assert.equal(page.value(), '他是人吗？'); assert.equal(page.messages().length, 0);
  page.send(); await page.flush();
  const posts = page.calls.filter(call => call.options.method === 'POST');
  assert.equal(JSON.parse(posts[0].options.body).requestId, JSON.parse(posts[1].options.body).requestId);
});

test('LAN HTTP without randomUUID can send and retry with the same request ID', async () => {
  const lanCrypto = { getRandomValues: array => webcrypto.getRandomValues(array) };
  const page = chat(false, false, lanCrypto); await page.flush();
  page.input('他是人吗？'); page.send(); await page.flush();
  assert.deepEqual(page.messages(), ['他是人吗？', '是']);
  const failed = chat(true, false, lanCrypto); await failed.flush();
  failed.input('他是人吗？'); failed.send(); await failed.flush(); failed.send(); await failed.flush();
  const posts = failed.calls.filter(call => call.options.method === 'POST');
  const ids = posts.map(call => JSON.parse(call.options.body).requestId);
  assert.equal(ids.length, 2); assert.equal(ids[0], ids[1]);
  assert.match(ids[0], /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test('request ID failure preserves input and releases the send lock for retry', async () => {
  const browserCrypto = {};
  const page = chat(false, false, browserCrypto); await page.flush();
  page.input('保留的问题'); page.send(); await page.flush();
  assert.equal(page.value(), '保留的问题');
  assert.equal(page.calls.filter(call => call.options.method === 'POST').length, 0);
  browserCrypto.getRandomValues = array => webcrypto.getRandomValues(array);
  page.send(); await page.flush();
  assert.deepEqual(page.messages(), ['保留的问题', '是']);
});

test('offer buttons, solution mode, restored pass and reset show only server-authorized answers', async () => {
  let progress = { sessionId: 'run-one', status: 'active', offerPending: false, surface: '谜面', hostName: '汤汤' };
  let messages = [];
  const server = options => {
    if (options.method === 'DELETE') { progress = { ...progress, sessionId: 'run-two', status: 'active', offerPending: false, base: undefined }; messages = []; }
    if (options.method === 'POST') {
      const body = JSON.parse(options.body);
      assert.equal(body.sessionId, progress.sessionId);
      if (body.action === 'question') progress.offerPending = true;
      if (body.action === 'continue') progress.offerPending = false;
      if (body.action === 'solution') progress = { ...progress, status: 'passed', offerPending: false, base: '测试汤底' };
      if (body.action === 'finish') progress = { ...progress, status: 'revealed', offerPending: false, base: '测试汤底' };
      messages = [{ id: body.requestId, role: 'assistant', content: '测试回复', created_at: '2026-10-29T00:00:00Z' }];
    }
    return { messages, progress: { ...progress } };
  };
  const page = chat(false, false, webcrypto, server); await page.flush();
  assert.equal(page.answer(), undefined);
  page.input('关键点？'); page.send(); await page.flush();
  assert.ok(page.regions().includes('是否结束查看汤底')); assert.equal(page.answer(), undefined);
  page.click('否，继续提问'); await page.flush();
  assert.ok(!page.regions().includes('是否结束查看汤底')); assert.equal(page.hasInput(), true);
  page.click('提交完整推理'); page.input('完整真相'); page.send(); await page.flush();
  assert.equal(page.answer(), '测试汤底'); assert.equal(page.hasInput(), false);
  const restored = chat(false, false, webcrypto, server); await restored.flush();
  assert.equal(restored.answer(), '测试汤底'); assert.equal(restored.hasInput(), false);
  restored.reset(); await restored.flush();
  assert.equal(restored.answer(), undefined); assert.equal(restored.hasInput(), true);
  restored.input('关键点？'); restored.send(); await restored.flush();
  restored.click('是，查看汤底'); await restored.flush();
  assert.equal(restored.answer(), '测试汤底'); assert.equal(progress.status, 'revealed');
});

test('hint button preserves an unsent question, restores remaining quota and resets with the game', async () => {
  let progress = { sessionId: 'hint-run', status: 'active', offerPending: false, hintLimit: 1, hintsUsed: 0, hintsRemaining: 1 };
  let messages = [];
  const server = options => {
    if (options.method === 'DELETE') { progress = { ...progress, hintsUsed: 0, hintsRemaining: 1 }; messages = []; }
    if (options.method === 'POST') {
      const body = JSON.parse(options.body); assert.equal(body.action, 'hint'); assert.equal(body.content, '申请提示');
      progress = { ...progress, hintsUsed: 1, hintsRemaining: 0 };
      messages = [{ id: 'hint', role: 'assistant', content: '提示：注意时间顺序。', created_at: '2026-10-29T00:00:00Z' }];
    }
    return { progress, messages };
  };
  const page = chat(false, false, webcrypto, server); await page.flush();
  assert.equal(page.hintCount(), 1); assert.equal(page.hintDisabled(), false);
  page.input('还没有发送的问题'); page.hint(); page.hint();
  assert.equal(page.hintDisabled(), true); await page.flush();
  assert.equal(page.calls.filter(c => c.options.method === 'POST').length, 1);
  assert.equal(page.value(), '还没有发送的问题'); assert.equal(page.hintCount(), 0); assert.equal(page.hintDisabled(), true);
  const restored = chat(false, false, webcrypto, server); await restored.flush();
  assert.equal(restored.hintCount(), 0); assert.equal(restored.hintDisabled(), true); assert.equal(restored.messages().length, 1);
  restored.reset(); await restored.flush();
  assert.equal(restored.hintCount(), 1); assert.equal(restored.hintDisabled(), false); assert.equal(restored.messages().length, 0);
});

test('a lost hint response retains the same request ID on retry and never clears the question draft', async () => {
  let attempts = 0;
  const server = options => {
    if (options.method === 'POST' && ++attempts === 1) throw new Error('连接中断');
    return { progress: { sessionId: 'run', status: 'active', hintLimit: 2, hintsUsed: attempts ? 1 : 0, hintsRemaining: attempts ? 1 : 2 }, messages: attempts > 1 ? [{ id: 'hint', role: 'assistant', content: '提示：检查因果关系。', created_at: '2026-10-29T00:00:00Z' }] : [] };
  };
  const page = chat(false, false, webcrypto, server); await page.flush();
  page.input('我的问题'); page.hint(); await page.flush();
  assert.equal(page.hintCount(), 2); assert.equal(page.value(), '我的问题');
  page.hint(); await page.flush();
  const posts = page.calls.filter(c => c.options.method === 'POST').map(c => JSON.parse(c.options.body));
  assert.equal(posts[0].requestId, posts[1].requestId); assert.equal(page.hintCount(), 1); assert.equal(page.value(), '我的问题');
});

 test('host opening appears once, survives chatting and returns after reset without a model call', async () => {
  const page = chat(); await page.flush();
  assert.equal(page.opening().length, 1);
  assert.match(page.opening()[0], /我是主持人汤汤/);
  assert.match(page.opening()[0], /申请提示.*申请揭晓/);
  assert.equal(page.calls.filter(c => c.options.method === 'POST').length, 0);
  page.input('开始'); page.send(); await page.flush();
  assert.equal(page.opening().length, 1);
  page.reset(); await page.flush();
  assert.equal(page.opening().length, 1); assert.equal(page.messages().length, 0);
});
