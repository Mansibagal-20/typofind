import assert from 'node:assert/strict';
import { companies, top } from './setup.js';

/** Make the same kind of slip at every position of every company's first word, and search for it. */
export function trySlips(makeSlip) {
  const failed = [];
  for (const name of new Set(companies.map((c) => c.name))) {
    const [first, ...rest] = name.split(' ');
    for (let i = 1; i < first.length - 1; i++) {
      const typed = [makeSlip(first, i), ...rest].join(' ');
      if (top(typed)?.name !== name) failed.push(typed);
    }
  }
  assert.deepEqual(failed.slice(0, 5), [], `${failed.length} not found`);
}
