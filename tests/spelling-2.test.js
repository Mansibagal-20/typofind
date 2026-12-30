import { test } from 'node:test';
import { trySlips } from './slips.js';

test('a doubled letter still finds the company', () => trySlips((w, i) => w.slice(0, i) + w[i] + w.slice(i)));
test('a wrong letter still finds the company', () => trySlips((w, i) => w.slice(0, i) + 'x' + w.slice(i + 1)));
