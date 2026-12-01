import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
function SoupChat() {}
function Roleplay() {}

function game(response, failed = false) {
  const slots = [], calls = [];
  let index = 0, effects = [], tree, back = false;
  const react = {
    useState(initial) { const key = index++; if (!(key in slots)) slots[key] = initial; return [slots[key], value => { slots[key] = typeof value === 'function' ? value(slots[key]) : value; }]; },
    useEffect(effect, deps) { const key = index++; if (!slots[key] || deps.some((value, i) => value !== slots[key][i])) effects.push(effect); slots[key] = deps; },
  };
  const jsx = (type, props) => ({ type, props });
  const context = { exports: {}, Error, AbortController, setTimeout, clearTimeout,
    localStorage: { getItem: () => 'test-session' },
    fetch: async (url, options) => { calls.push({ url, options }); return { ok: !failed, json: async () => failed ? { error: '作品不可用' } : { story: response } }; },
    require: name => name === 'react' ? react : name === './soup-game-chat' ? { default: SoupChat } : name === './roleplay-game' ? { default: Roleplay } : name === './api-config' ? { API_BASE_URL: 'http://test' } : { jsx, jsxs: jsx },
  };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../app/story-game-page.tsx', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, context);
  function render() { index = 0; tree = context.exports.default({ storyId: 'public-one', userId: 'viewer', onBack: () => { back = true; } }); const pending = effects; effects = []; pending.forEach(effect => effect()); }
  function nodes(node = tree) {
    if (!node || typeof node !== 'object') return [];
    if (Array.isArray(node)) return node.filter(item => item !== undefined).flatMap(nodes);
    return [node, ...nodes(node.props?.children ?? null)];
  }
  function strings(node = tree) {
    if (typeof node === 'string' || typeof node === 'number') return String(node);
    if (!node || typeof node !== 'object') return '';
    if (Array.isArray(node)) return node.map(strings).join(' ');
    return strings(node.props?.children ?? null);
  }
  render();
  return { calls, text: strings, tree: () => tree, back: () => back, chat: () => nodes().find(node => node.type === SoupChat)?.props, roleplay: () => nodes().find(node => node.type === Roleplay)?.props,
    flush: async () => { await new Promise(resolve => setImmediate(resolve)); render(); },
    click: text => { nodes().find(n => n.type === 'button' && n.props.children === text).props.onClick(); render(); },
  };
}
const plot = { id: 'public-one', title: '真实作品', genre: '奇幻', authorName: '作者', storyLength: 'long', chapters: [{ title: '开始', content: '第一章正文', cast: ['角色甲'] }, { title: '终幕', content: '第二章正文', cast: [] }], existingCharacters: [], customCharacters: [{ name: '角色甲', traits: '绝密身份介绍' }], canViewSecrets: false };

test('cards open a standalone authenticated roleplay game without directly exposing chapter text', async () => {
  const page = game(plot); await page.flush();
  assert.equal(page.tree().type, 'section'); assert.equal(page.tree().props['aria-label'], '故事游戏页面');
  assert.equal(page.calls[0].url, 'http://test/api/stories/public-one');
  assert.equal(page.calls[0].options.headers.Authorization, 'Bearer test-session');
  assert.equal(page.roleplay().storyId, 'public-one');
  assert.doesNotMatch(page.text(), /第一章正文|第二章正文|绝密身份介绍/);
  page.click('← 返回故事厅'); assert.equal(page.back(), true);
});

test('soup uses a chat workspace without the former panels or private values, for every viewer', async () => {
  const soup = { ...plot, gameType: 'turtleSoup', hostName: '汤汤', chapters: [], turtleSoup: { surface: '公开汤面', base: '绝密汤底', difficulty: 'hard', hintLimit: 3, hintsUsed: 1, status: 'in_progress' } };
  const ordinary = game(soup); await ordinary.flush();
  assert.equal(ordinary.chat().surface, '公开汤面');
  assert.equal(ordinary.chat().hostName, '汤汤');
  assert.doesNotMatch(ordinary.text(), /绝密汤底|绝密身份介绍|游戏信息|参与角色/);
  const privileged = game({ ...soup, canViewSecrets: true }); await privileged.flush();
  assert.doesNotMatch(privileged.text(), /绝密汤底|绝密身份介绍|游戏信息|参与角色/);
  assert.doesNotMatch(JSON.stringify(privileged.chat()), /绝密汤底|绝密身份介绍/);
});

test('failed detail loads do not fall back to unverified private content', async () => {
  const page = game(plot, true); await page.flush();
  assert.match(page.text(), /作品不可用/);
  assert.doesNotMatch(page.text(), /第一章正文|绝密身份介绍/);
  page.click('重新加载'); await page.flush();
  assert.equal(page.calls.length, 2);
});
