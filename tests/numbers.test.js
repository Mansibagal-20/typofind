import { test } from 'node:test';
import assert from 'node:assert/strict';
import { companies, search, top } from './setup.js';

test('every company number finds exactly one company, however it is typed', () => {
  for (const c of companies) {
    const n = c.number;
    for (const q of [n, n.toLowerCase(), `CIN: ${n}`, `${n.slice(0, 6)} ${n.slice(6, 12)}-${n.slice(12)}`]) {
      assert.deepEqual(search(q).results.map((x) => x.company.number), [n], q);
    }
  }
});

test('one wrong character in a company number still finds it', () => {
  for (const c of companies) {
    for (const i of [2, 7, 10, 17]) {
      const typo = c.number.slice(0, i) + (c.number[i] === '9' ? '8' : /\d/.test(c.number[i]) ? '9' : 'Q') + c.number.slice(i + 1);
      assert.equal(top(typo)?.number, c.number, typo);
    }
  }
});
