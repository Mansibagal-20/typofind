import { test } from 'node:test';
import { trySlips } from './slips.js';

test('a missing letter still finds the company', () => trySlips((w, i) => w.slice(0, i) + w.slice(i + 1)));
test('two swapped letters still find the company', () => trySlips((w, i) => w.slice(0, i) + w[i + 1] + w[i] + w.slice(i + 2)));
