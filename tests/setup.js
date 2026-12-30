import { readFileSync } from 'node:fs';
import { toCompanies } from '../src/data.js';
import { createSearch } from '../src/search.js';

export const companies = toCompanies(readFileSync(new URL('../data/companies.csv', import.meta.url), 'utf8'));
export const search = createSearch(companies);
export const top = (q) => search(q).results[0]?.company;
