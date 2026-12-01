import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const context = { exports: {}, Date };
const source = fs.readFileSync(new URL('../app/chat-dates.ts', import.meta.url), 'utf8');
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, context);
const dividers = messages => Array.from(context.exports.getChatDateDividers(messages));
const message = (year, month, day, hour, minute) => ({ created_at: new Date(year, month - 1, day, hour, minute).toISOString() });

test('same-day messages get only one date; midnight adds the next date', () => {
  assert.deepEqual(dividers([
    message(2026, 10, 26, 9, 0), message(2026, 10, 26, 23, 59),
    message(2026, 10, 27, 0, 0), message(2026, 10, 27, 10, 28),
  ]), ['2026年10月26日', null, '2026年10月27日', null]);
});

test('dates are based on historical timestamps rather than today or the display clock', () => {
  assert.deepEqual(dividers([
    { ...message(2025, 12, 31, 23, 59), time: '刚刚' },
    { ...message(2026, 1, 1, 0, 0), time: '刚刚' },
  ]), ['2025年12月31日', '2026年1月1日']);
});

test('adding a live next-day message produces the date without reloading', () => {
  const history = [message(2026, 10, 26, 12, 0)];
  assert.deepEqual(dividers(history), ['2026年10月26日']);
  assert.deepEqual(dividers([...history, message(2026, 10, 28, 8, 0)]), ['2026年10月26日', '2026年10月28日']);
});

test('missing or invalid timestamps do not invent dates or duplicate known dates', () => {
  assert.deepEqual(dividers([{}, { created_at: 'invalid' }, message(2026, 10, 27, 8, 0), {}, message(2026, 10, 27, 9, 0)]), [null, null, '2026年10月27日', null, null]);
  assert.deepEqual(dividers([]), []);
});
