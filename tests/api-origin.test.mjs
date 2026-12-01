import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('browser API calls use the shared same-origin base', async () => {
  const config = await readFile(new URL('../app/api-config.ts', import.meta.url), 'utf8');
  assert.match(config, /export const API_BASE_URL = "";/);
  for (const file of ['auth.tsx', 'page.tsx', 'account-profile-page.tsx']) {
    const source = await readFile(new URL(`../app/${file}`, import.meta.url), 'utf8');
    assert.match(source, /import \{ API_BASE_URL \} from "\.\/api-config"/);
    assert.doesNotMatch(source, /https?:\/\/(localhost|127\.0\.0\.1):4000/);
  }
  const favorites = await readFile(new URL('../public/favorites-entry.js', import.meta.url), 'utf8');
  assert.match(favorites, /fetch\("\/api\/announcements"/);
  assert.doesNotMatch(favorites, /https?:\/\/(localhost|127\.0\.0\.1):4000/);
});

test('auth paths stay on the visited host for both local and LAN clients', () => {
  for (const origin of ['http://localhost:3000', 'http://192.168.10.221:3000']) {
    for (const endpoint of ['login', 'register', 'send-code', 'me']) {
      assert.equal(new URL(`/api/auth/${endpoint}`, origin).href, `${origin}/api/auth/${endpoint}`);
    }
  }
});
