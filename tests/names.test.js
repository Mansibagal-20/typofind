import { test } from 'node:test';
import assert from 'node:assert/strict';
import { companies, search } from './setup.js';

test('every company is a top match for its own exact name', () => {
  for (const c of companies) {
    const r = search(c.name).results;
    const ties = r.filter((x) => x.score >= r[0].score - 1e-9).map((x) => x.company.number);
    assert.ok(ties.includes(c.number), c.name);
  }
});

test('every old name finds the renamed company, marked as an old-name match', () => {
  for (const c of companies.filter((x) => x.oldName)) {
    const r = search(c.oldName).results.slice(0, 10).find((x) => x.company.number === c.number);
    assert.ok(r, `${c.oldName} -> ${c.name}`);
    assert.equal(r.via, 'old');
  }
});
