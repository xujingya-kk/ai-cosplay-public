import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
const root = path.resolve(import.meta.dirname, '..');
function load(relative) {
  const filename = path.join(root, relative);
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, require: name => load(path.relative(root, path.resolve(path.dirname(filename), name + '.ts'))) });
  return exports;
}
const { SITE_SKINS, getSiteSkin, resolveSkinAsset, skinVariables, skinPreferenceKey } = load('app/site-skins.ts');
test('the default skin includes existing artwork and all stylesheet layers', () => {
  const skin = getSiteSkin();
  assert.equal(SITE_SKINS.length, 1);
  for (const asset of Object.values(skin.assets)) assert.ok(fs.existsSync(path.join(root, 'public', asset)), asset);
  const bundle = fs.readFileSync(path.join(root, 'app/skins/purple-dream.css'), 'utf8');
  for (const match of bundle.matchAll(/@import "([^"]+)"/g)) assert.ok(fs.existsSync(path.resolve(root, 'app/skins', match[1])), match[1]);
  for (const area of ['auth-theme', 'chat', 'forum-theme', 'story-creation-page', 'account-profile-page', 'delete-friend-dialog']) assert.ok(bundle.includes(area + '.css'));
});
test('skin changes share asset overrides across CSS and images, preserving personal images', () => {
  const base = getSiteSkin();
  const next = { ...base, assets: { 'forum-like': '/skins/example/like.png' } };
  assert.equal(resolveSkinAsset(next, '/forum-like.png'), '/skins/example/like.png');
  assert.equal(skinVariables(next)['--skin-forum-like'], 'url("/skins/example/like.png")');
  assert.equal(resolveSkinAsset(next, '/forum-scene.png'), '/forum-scene.png');
  assert.equal(skinVariables(next)['--skin-forum-scene'], 'url("/forum-scene.png")');
  for (const personal of ['data:image/png;base64,avatar', 'https://example.com/upload.png']) assert.equal(resolveSkinAsset(next, personal), personal);
});
test('missing skins fall back safely and preferences use separate account keys', () => {
  assert.equal(getSiteSkin('removed-skin').id, 'purple-dream');
  assert.equal(getSiteSkin(null).id, 'purple-dream');
  assert.notEqual(skinPreferenceKey('one'), skinPreferenceKey('two'));
});
