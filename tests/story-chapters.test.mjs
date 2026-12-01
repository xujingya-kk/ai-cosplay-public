import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { webcrypto } from 'node:crypto';

// Exercise the component's state and storage without touching a user's browser draft.
function editor(stored, storyId, isNew = false, onAddToChatLibrary, onPublishStory) {
  const slots = [];
  let cursor = 0, effects = [], tree, saved = JSON.stringify(stored), fail = false;
  const react = {
    useRef(initial) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = { current: initial };
      return slots[index];
    },
    useLayoutEffect(effect, deps) { react.useEffect(effect, deps); },
    useState(initial) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = initial;
      return [slots[index], value => { slots[index] = typeof value === 'function' ? value(slots[index]) : value; }];
    },
    useEffect(effect, deps) {
      const index = cursor++;
      if (!slots[index] || deps.some((value, i) => value !== slots[index][i])) effects.push(effect);
      slots[index] = deps;
    },
  };
  const jsx = (type, props) => ({ type, props });
  const code = ts.transpileModule(fs.readFileSync(new URL('../app/story-creation-page.tsx', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const storage = new Map();
  const localStorage = {
    getItem: key => storyId ? storage.get(key) ?? null : saved,
    setItem: (key, value) => { if (fail) throw Error('Quota exceeded'); if (storyId) storage.set(key, value); else saved = value; },
  };
  const libraryContext = { exports: {}, localStorage };
  const authorContext = { exports: {}, crypto: webcrypto, require: () => ({ jsx, jsxs: jsx }) };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../app/roleplay-author-settings.tsx', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, authorContext);
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../app/story-library.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, libraryContext);
  if (storyId && !isNew) libraryContext.exports.saveStoryRecord('test-user', storyId, JSON.stringify(stored));
  let returned = false;
  const characters = [];
  const context = { exports: {}, Error, crypto: webcrypto, require: name => name === 'react' ? react : name === './story-library' ? libraryContext.exports : name === './roleplay-author-settings' ? authorContext.exports : { jsx, jsxs: jsx }, localStorage };
  vm.runInNewContext(code, context);
  function render() {
    cursor = 0;
    tree = context.exports.default({ userId: 'test-user', characters, storyId, isNew, onAddToChatLibrary, onPublishStory, onBack() { returned = true; } });
    const pending = effects; effects = [];
    pending.forEach(effect => effect());
  }
  function nodes(node = tree) {
    if (!node || typeof node !== 'object') return [];
    if (Array.isArray(node)) return node.filter(item => item !== undefined).flatMap(nodes);
    if (node.type === authorContext.exports.PlayerIdentityEditor || node.type === authorContext.exports.SceneSettingsEditor) return [node, ...nodes(node.type(node.props))];
    return [node, ...nodes(node.props?.children ?? null)];
  }
  function settle() { render(); render(); render(); }
  settle();
  return {
    data: () => JSON.parse(storyId ? libraryContext.exports.readStoryRecord('test-user', storyId) : saved),
    records: () => libraryContext.exports.loadStoryLibrary('test-user'),
    returned: () => returned,
    hasExitPrompt: () => nodes().some(n => n.props?.onDiscard),
    answerExit: save => { const prompt = nodes().find(n => n.props?.onDiscard); prompt.props[save ? 'onSaveDraft' : 'onDiscard'](); settle(); },
    field: (label, value) => { nodes().find(n => n.props?.['aria-label'] === label).props.onChange({ target: { value } }); settle(); },
    checkboxes: () => nodes().filter(n => n.type === 'input' && n.props.type === 'checkbox' && !n.props['aria-label']?.startsWith('参演角色 ')).length,
    cast: () => nodes().filter(n => n.type === 'input' && n.props['aria-label']?.startsWith('参演角色 ')).map(n => ({ label: n.props['aria-label'], checked: n.props.checked })),
    toggleCast: name => { nodes().find(n => n.type === 'input' && n.props['aria-label'] === '参演角色 ' + name).props.onChange(); settle(); },
    hasChapterFields: () => nodes().some(n => n.props?.className === 'story-chapter-fields'),
    hasField: label => nodes().some(n => n.props?.['aria-label'] === label),
    hasButton: label => nodes().some(n => n.type === 'button' && n.props.children === label),
    flush: async () => { await new Promise(resolve => setImmediate(resolve)); settle(); },
    roleNotice: () => nodes().filter(n => n.props?.role === 'status').map(n => n.props.children).join(' '),
    headerNotice: () => nodes().find(n => n.type === 'small' && n.props?.role === 'status').props.children,
    input: value => { nodes().find(n => n.props?.className === 'story-creation-body-input').props.onChange({ target: { value } }); settle(); },
    click: label => { nodes().find(n => n.type === 'button' && n.props.children === label).props.onClick(); settle(); },
    select: value => { nodes().find(n => n.type === 'select' && typeof n.props.value === 'number').props.onChange({ target: { value } }); settle(); },
    genre: value => { nodes().find(n => n.type === 'select' && typeof n.props.value === 'string').props.onChange({ target: { value } }); settle(); },
    content: () => nodes().find(n => n.props?.className === 'story-creation-body-input').props.value,
    fail: () => { fail = true; },
    notice: () => nodes().find(n => n.props?.className === 'story-chapter-notice').props.children,
  };
}

test('restored published characters retain their persona when absent from the current chat library', () => {
  const page = editor({ title: '恢复作品', chapters: [{ title: '开场', content: '正文', castIds: ['existing:restored-existing-0'] }], characterIds: ['restored-existing-0'], roleplayPolicy: { existingCharacters: [{ id: 'restored-existing-0', name: '汤汤', traits: '私密主持人人设' }] } }, 'restored');
  assert.equal(page.checkboxes(), 1);
  assert.equal(page.cast()[0].checked, true);
  assert.equal(page.data().roleplayPolicy.existingCharacters[0].traits, '私密主持人人设');
});

test('untouched new work exits directly without confirmation or a stored card', () => {
  const page = editor(null, 'untouched', true);
  page.click('← 返回作者页面');
  assert.equal(page.hasExitPrompt(), false);
  assert.equal(page.returned(), true);
  assert.equal(page.records().length, 0);
});

test('reverting all edits to the empty draft exits directly', () => {
  const page = editor(null, 'reverted', true);
  page.input('临时输入');
  page.input('');
  page.click('← 返回作者页面');
  assert.equal(page.hasExitPrompt(), false);
  assert.equal(page.returned(), true);
  assert.equal(page.records().length, 0);
});

test('author stores public identities, separate openings, completion rules and private endings', () => {
  const page = editor({ title: '故事', content: '私密剧本' });
  page.field('玩家身份 1 名称', '调查员'); page.field('玩家身份 1 介绍', '公开可选身份');
  page.field('默认结局标题', '归来'); page.field('默认结局内容', '隐藏结局');
  page.field('公开开场', '你来到书房。'); page.field('场景目标', '调查书桌');
  page.field('场景完成条件', 'keyword'); page.field('目标关键词', '信件');
  const restored = editor(page.data());
  assert.equal(restored.data().playerIdentities[0].name, '调查员');
  assert.equal(restored.data().endingText, '隐藏结局');
  assert.equal(restored.data().chapters[0].scene.opening, '你来到书房。');
  assert.equal(restored.data().chapters[0].scene.keyword, '信件');
  assert.equal(restored.content(), '私密剧本');
});

test('game category swaps plot fields for soup settings and keeps both drafts on reload', () => {
  const page = editor({ title: '作品', content: '原有剧情正文' });
  assert.equal(page.data().gameType, 'roleplay');
  page.field('玩法分类', 'turtleSoup');
  assert.equal(page.hasChapterFields(), false);
  assert.equal(page.hasField('故事篇幅'), false);
  assert.equal(page.hasButton('保存本章'), false);
  for (const field of ['海龟汤汤面', '海龟汤汤底', '海龟汤难度', '海龟汤提示次数上限', '海龟汤已用提示次数', '海龟汤当前状态']) assert.equal(page.hasField(field), true);
  page.field('海龟汤汤面', '公开谜面'); page.field('海龟汤汤底', '隐藏真相');
  page.field('海龟汤难度', 'hard'); page.field('海龟汤提示次数上限', '5');
  page.field('海龟汤当前状态', 'in_progress');
  page.click('保存海龟汤');
  assert.equal(page.data().turtleSoup.base, '隐藏真相');
  assert.equal(page.data().turtleSoup.hintLimit, 5);
  assert.equal(page.data().turtleSoup.hintsUsed, 0);
  const restored = editor(page.data());
  assert.equal(restored.hasField('海龟汤汤面'), true);
  assert.equal(restored.data().turtleSoup.difficulty, 'hard');
  restored.field('玩法分类', 'roleplay');
  assert.equal(restored.content(), '原有剧情正文');
  assert.equal(restored.data().turtleSoup.base, '隐藏真相');
});

test('soup publishes with no plot chapter but requires an answer and valid hint counts', async () => {
  let calls = 0;
  const page = editor({ title: '谜题' }, 'soup-one', false, undefined, async (_id, data) => {
    calls++;
    assert.equal(JSON.parse(data).gameType, 'turtleSoup');
    assert.equal(JSON.parse(data).turtleSoup.base, '真相');
    assert.deepEqual(JSON.parse(data).turtleSoup.keyPoints, ['关键人物', '核心原因']);
  });
  page.field('玩法分类', 'turtleSoup'); page.field('海龟汤汤面', '谜面');
  page.field('海龟汤必猜关键点', '关键人物\n核心原因');
  page.click('发布作品'); await page.flush();
  assert.equal(calls, 0); assert.match(page.headerNotice(), /汤面与汤底/);
  page.field('海龟汤汤底', '真相'); page.field('海龟汤提示次数上限', '101');
  page.click('发布作品'); await page.flush();
  assert.equal(calls, 0); assert.match(page.headerNotice(), /提示次数/);
  page.field('海龟汤提示次数上限', '3'); page.click('发布作品'); await page.flush();
  assert.equal(calls, 1); assert.equal(page.records()[0].gameType, 'turtleSoup');
  const restored = editor(page.data());
  assert.deepEqual(restored.data().turtleSoup.keyPoints, ['关键人物', '核心原因']);
});

test('short stories hide chapter controls, save body and keep long-story content when switching', () => {
  const page = editor({ chapters: [{ title: '第一章', content: '长故事第一章' }, { title: '第二章', content: '长故事第二章' }] });
  assert.equal(page.hasChapterFields(), true);
  page.select('1');
  page.field('故事篇幅', 'short');
  assert.equal(page.hasChapterFields(), false);
  assert.equal(page.hasButton('保存并添加下一章'), false);
  assert.equal(page.hasButton('保存正文'), true);
  page.input('完整短故事'); page.click('保存正文');
  assert.equal(page.data().shortContent, '完整短故事');
  assert.equal(page.data().chapters[1].content, '长故事第二章');
  const restored = editor(page.data());
  assert.equal(restored.hasChapterFields(), false);
  assert.equal(restored.content(), '完整短故事');
  restored.field('故事篇幅', 'long'); restored.select('1');
  assert.equal(restored.content(), '长故事第二章');
  assert.equal(restored.data().shortContent, '完整短故事');
});

test('scene cast is independent per chapter and short story and persists on reload', () => {
  const page = editor({ chapters: [{ title: '', content: '第一章' }, { title: '', content: '第二章' }], customCharacters: [
    { id: 'one', name: '林月', description: '旅行者' }, { id: 'two', name: '林夕', description: '守卫' },
  ] });
  assert.equal(page.cast().every(role => role.checked), true);
  page.toggleCast('林夕');
  assert.deepEqual(page.data().chapters[0].castIds, ['custom:one']);
  page.select('1'); assert.equal(page.cast().every(role => role.checked), true);
  page.toggleCast('林月');
  assert.deepEqual(page.data().chapters[1].castIds, ['custom:two']);
  page.field('故事篇幅', 'short'); page.toggleCast('林月'); page.toggleCast('林夕');
  assert.deepEqual(page.data().shortCastIds, []);
  assert.equal(page.data().customCharacters.length, 2); // Excluding a scene does not delete story roles.
  const restored = editor(page.data());
  assert.equal(restored.cast().every(role => !role.checked), true);
  restored.field('故事篇幅', 'long');
  assert.equal(restored.cast().find(role => role.label === '参演角色 林月').checked, true);
  assert.equal(restored.cast().find(role => role.label === '参演角色 林夕').checked, false);
});

test('hidden long-story text does not satisfy short-story publishing requirements', async () => {
  let calls = 0;
  const page = editor({ title: '短篇作品', content: '长篇旧正文' }, 'short-work', false, undefined, async (_id, data) => {
    calls++;
    assert.equal(JSON.parse(data).storyLength, 'short');
    assert.equal(JSON.parse(data).shortContent, '短故事正文');
  });
  page.field('故事篇幅', 'short'); page.click('发布作品'); await page.flush();
  assert.equal(calls, 0);
  assert.match(page.headerNotice(), /故事正文/);
  page.input('短故事正文'); page.click('发布作品'); await page.flush();
  assert.equal(calls, 1);
  assert.equal(page.records()[0].storyLength, 'short');
  assert.equal(page.records()[0].chapterCount, 1);
});

test('changing genre or adding a character still requires confirmation', () => {
  const changedGenre = editor(null, 'genre-change', true);
  changedGenre.genre('悬疑');
  changedGenre.click('← 返回作者页面');
  assert.equal(changedGenre.hasExitPrompt(), true);
  assert.equal(changedGenre.returned(), false);
  const changedRoles = editor(null, 'role-change', true);
  changedRoles.click('＋ 新建角色');
  changedRoles.click('← 返回作者页面');
  assert.equal(changedRoles.hasExitPrompt(), true);
  assert.equal(changedRoles.returned(), false);
});

test('new work asks on return and no discards all provisional content without a card', () => {
  const page = editor(null, 'new-work', true);
  page.input('本次填写的正文');
  page.click('保存并添加下一章');
  assert.equal(page.records().length, 0);
  page.click('← 返回作者页面');
  assert.equal(page.hasExitPrompt(), true);
  assert.equal(page.returned(), false);
  page.answerExit(false);
  assert.equal(page.returned(), true);
  assert.equal(page.records().length, 0);
});

test('yes stores new work in drafts; failed save keeps the editor content', () => {
  const page = editor(null, 'new-draft', true);
  page.input('需要保存的正文');
  page.click('← 返回作者页面');
  page.answerExit(true);
  assert.equal(page.returned(), true);
  assert.equal(page.records().length, 1);
  assert.equal(page.records()[0].status, 'draft');
  assert.equal(page.data().chapters[0].content, '需要保存的正文');
  const failed = editor(null, 'failed-new', true);
  failed.input('不能丢失');
  failed.click('← 返回作者页面');
  failed.fail();
  failed.answerExit(true);
  assert.equal(failed.returned(), false);
  assert.equal(failed.content(), '不能丢失');
  assert.equal(failed.records().length, 0);
});

test('author editor stores drafts and published works with their chapters and returns', async () => {
  let published = 0;
  const page = editor({ title: '作者作品', content: '第一章', characterIds: [] }, 'work-one', false, undefined, async (id, data) => {
    assert.equal(id, 'work-one');
    assert.equal(JSON.parse(data).chapters[0].content, '继续写下的正文');
    published++;
  });
  page.input('继续写下的正文');
  page.click('存入草稿箱');
  assert.equal(page.returned(), true);
  assert.equal(page.records()[0].status, 'draft');
  assert.equal(page.data().chapters[0].content, '继续写下的正文');
  page.click('发布作品'); await page.flush();
  assert.equal(page.records().length, 1);
  assert.equal(page.records()[0].status, 'work');
  assert.equal(page.records()[0].published, true);
  assert.equal(published, 1);
  assert.equal(page.data().roleplayPolicy.strictCharacterConsistency, true);
});

test('publishing rejects empty stories and failures preserve an unpublished draft', async () => {
  let calls = 0;
  const page = editor({ title: '作者作品', chapters: [{ title: '', content: '' }] }, 'failed-publish', true, undefined, async () => { calls++; throw new Error('发布服务不可用'); });
  // New editors intentionally do not load a stored payload.
  page.click('发布作品'); await page.flush();
  assert.equal(calls, 0);
  assert.match(page.headerNotice(), /名称/);
  const failed = editor({ title: '作者作品', content: '不能丢失的正文' }, 'retry-publish', false, undefined, async () => { calls++; throw new Error('发布服务不可用'); });
  failed.click('发布作品'); await failed.flush();
  assert.equal(calls, 1);
  assert.equal(failed.returned(), false);
  assert.notEqual(failed.records()[0].published, true);
  assert.equal(failed.content(), '不能丢失的正文');
  assert.match(failed.headerNotice(), /发布服务不可用/);
});

test('publishing prevents duplicate requests while awaiting the server', async () => {
  let calls = 0, complete;
  const page = editor({ title: '作者作品', content: '正文' }, 'pending-publish', false, undefined, () => { calls++; return new Promise(resolve => { complete = resolve; }); });
  page.click('发布作品'); page.click('正在发布…');
  assert.equal(calls, 1);
  assert.equal(page.returned(), false);
  complete(); await page.flush();
  assert.equal(page.records()[0].published, true);
});

test('legacy text migrates; chapters save, switch and survive remount', () => {
  const page = editor({ title: '旧草稿', content: '原来的正文', characterIds: [] });
  assert.equal(page.content(), '原来的正文');
  page.click('保存并添加下一章');
  assert.equal(page.data().chapters.length, 2);
  assert.equal(page.content(), '');
  page.input('第二章正文');
  page.click('保存本章');
  page.select('0');
  assert.equal(page.content(), '原来的正文');
  page.input('修改后的第一章');
  const restored = editor(page.data());
  assert.equal(restored.content(), '修改后的第一章');
  restored.select('1');
  assert.equal(restored.content(), '第二章正文');
});

test('empty chapter and failed storage cannot create another chapter', () => {
  const page = editor(null);
  page.click('保存并添加下一章');
  assert.equal(page.data().chapters.length, 1);
  page.input('正文');
  page.fail();
  page.click('保存并添加下一章');
  assert.equal(page.data().chapters.length, 1);
  assert.equal(page.content(), '正文');
  assert.match(page.notice(), /保存失败/);
});

test('custom characters participate by default and can be edited or deleted without losing chapters', () => {
  const page = editor({ content: '原正文', characterIds: ['existing-role'] });
  page.click('＋ 新建角色');
  page.field('自创角色 1 姓名', '林月');
  page.field('自创角色 1 设定', '负责调查的旅行者');
  assert.equal(page.data().customCharacters[0].name, '林月');
  assert.equal(page.data().chapters[0].content, '原正文');
  assert.deepEqual(page.data().characterIds, ['existing-role']);
  const restored = editor(page.data());
  restored.field('自创角色 1 姓名', '林夕');
  assert.equal(restored.checkboxes(), 0);
  assert.equal(restored.data().customCharacters[0].selected, true);
  assert.equal(restored.data().customCharacters[0].name, '林夕');
  assert.equal(restored.data().customCharacters[0].description, '负责调查的旅行者');
  restored.click('＋ 新建角色');
  assert.equal(restored.data().customCharacters.length, 2);
  restored.click('删除角色');
  assert.equal(restored.data().customCharacters.length, 1);
  assert.equal(restored.data().chapters[0].content, '原正文');
});

test('previously unselected custom roles now participate; library links survive reload', () => {
  const page = editor({ customCharacters: [{ id: 'stable-role', name: '林月', description: '旅行者', selected: false, chatCharacterId: 'chat-copy' }] });
  assert.equal(page.data().customCharacters[0].selected, true);
  assert.equal(page.data().customCharacters[0].id, 'stable-role');
  assert.equal(page.data().customCharacters[0].chatCharacterId, 'chat-copy');
  assert.equal(page.data().roleplayPolicy.customCharacters.length, 1);
});

test('library import validates content, prevents concurrent copies and preserves chapters on delete', async () => {
  let imports = 0, resolve;
  const page = editor({ content: '保留的章节' }, undefined, false, (name, traits) => {
    imports++;
    assert.equal(name, '林月'); assert.equal(traits, '旅行者');
    return new Promise(done => { resolve = done; });
  });
  page.click('＋ 新建角色');
  page.click('加入角色聊天库');
  assert.equal(imports, 0);
  assert.match(page.roleNotice(), /请先填写/);
  page.field('自创角色 1 姓名', '林月');
  page.field('自创角色 1 设定', '旅行者');
  page.click('加入角色聊天库');
  page.click('正在加入…');
  assert.equal(imports, 1);
  resolve({ id: 'chat-copy' });
  await page.flush();
  assert.equal(page.data().customCharacters[0].chatCharacterId, 'chat-copy');
  assert.match(page.roleNotice(), /已加入角色聊天库/);
  page.click('删除角色');
  assert.equal(page.data().customCharacters.length, 0);
  assert.equal(page.data().chapters[0].content, '保留的章节');
  assert.equal(imports, 1);
});

test('failed library imports keep role data and allow retry', async () => {
  let calls = 0;
  const page = editor({ customCharacters: [{ id: 'one', name: '林月', description: '旅行者' }] }, undefined, false, async () => {
    if (++calls === 1) throw new Error('服务暂时不可用');
    return { id: 'retry-copy' };
  });
  page.click('加入角色聊天库'); await page.flush();
  assert.equal(page.data().customCharacters[0].chatCharacterId, undefined);
  assert.match(page.roleNotice(), /服务暂时不可用/);
  page.click('加入角色聊天库'); await page.flush();
  assert.equal(page.data().customCharacters[0].chatCharacterId, 'retry-copy');
});

test('role policy is saved and incomplete participating characters block chapter progression', () => {
  const page = editor({ content: '第一章正文' });
  page.click('＋ 新建角色');
  page.field('自创角色 1 姓名', '林月');
  page.click('保存并添加下一章');
  assert.equal(page.data().chapters.length, 1);
  assert.match(page.notice(), /补全/);
  assert.equal(page.data().roleplayPolicy.customCharacters.length, 0);
  page.field('自创角色 1 设定', '谨慎、不说谎，不具备魔法能力');
  page.click('保存并添加下一章');
  assert.equal(page.data().chapters.length, 2);
  assert.equal(page.data().roleplayPolicy.strictCharacterConsistency, true);
  assert.equal(page.data().roleplayPolicy.customCharacters[0].traits, '谨慎、不说谎，不具备魔法能力');
});
