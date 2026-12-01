import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const jsx = (type, props) => ({ type, props });
function Actions() {}
const context = { exports: {}, require: name => name === './story-actions' ? { default: Actions } : { jsx, jsxs: jsx } };
vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../app/story-hall-card.tsx', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText, context);
function nodes(node) {
  if (!node || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(nodes);
  return [node, ...nodes(node.props?.children)];
}

test('every published card has a native read button opening the full story; actions stay independent', () => {
  const story = { id: 'published-one', title: '真实作品', genre: '奇幻', authorName: '作者', summary: '故事简介', chapters: [{ content: '完整正文' }] };
  const opened = []; let favorites = 0;
  const tree = context.exports.default({ story, index: 0, userId: 'reader', saved: false, onOpen: item => opened.push(item), onFavorite: () => favorites++ });
  const read = nodes(tree).find(node => node.type === 'button');
  assert.equal(read.props.type, 'button');
  assert.equal(read.props['aria-label'], '进入《真实作品》游戏');
  assert.match(read.props.className, /story-card-link/);
  const actions = nodes(tree).find(node => node.type === Actions);
  actions.props.onFavorite();
  assert.equal(favorites, 1); assert.equal(opened.length, 0);
  read.props.onClick();
  assert.equal(opened[0], story);
  assert.equal(actions.props.story.id, story.id);
});

test('hall feed and ranking use published stories and do not add example or blank cards', () => {
  const source = fs.readFileSync(new URL('../app/page.tsx', import.meta.url), 'utf8');
  const hall = source.slice(source.indexOf('    {workspaceView === "game" && gameInviteStep === "lobby" && !gameCreationOpen'));
  assert.doesNotMatch(hall, /gameScripts\.slice|story-card-placeholder/);
  assert.match(hall, /rankedStories\.map/);
  assert.match(source, /rankStories\(publishedStories\)\.slice\(0, 3\)/);
  assert.match(hall, /onClick=\{\(\) => setReadingStory\(story\)\}/);
  assert.match(source, /const hallStories = publishedStories\.map/);
  assert.match(source, /<StoryGamePage /);
  assert.doesNotMatch(source, /PublishedStoryReader/);
});
