import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv } from '../src/data.js';
import { applyFilters } from '../src/search.js';
import { companies, search, top } from './setup.js';

const brands = (q) => [...new Set(search(q).results.map((r) => r.company.name.split(' ')[0]))];

test('loads all 600 companies', () => assert.equal(companies.length, 600));

test('csv parser copes with quotes, commas and Windows line endings', () => {
  assert.deepEqual(parseCsv('a,b\r\n"x, y","say ""hi"""\r\n'), [['a', 'b'], ['x, y', 'say "hi"']]);
});

test('spellings people are likely to use', () => {
  const cases = { vasundhara: 'Vasundhra', wasundara: 'Vasundhra', kaveri: 'Kaveriya', cauvery: 'Kaveriya', sahyadri: 'Sahyadriya', zefirus: 'Zephyrus', chandrika: 'Chandika', arohan: 'Aarohan', 'blue peak': 'Bluepeak', 'west brook': 'Westbrooke', 'lotus feild': 'Lotusfield', harborly: 'Harbourly', quilon: 'Quillon', yashodip: 'Yashodeep', nilgiri: 'Nilgirica', girnaar: 'Girnar', jaldara: 'Jaldhara', devgiree: 'Devgiri', falconary: 'Falconry' };
  for (const [typed, brand] of Object.entries(cases)) assert.equal(brands(typed)[0], brand, typed);
});

test('legal endings, joined words and extra words do not get in the way', () => {
  for (const q of ['Manthan Logistics', 'manthan logistics pvt ltd', 'MANTHAN LOGISTICS PVT.LTD.', 'M/s Manthan Logistics (P) Ltd', 'manthan logistic privte limted', 'manthanlogistics', 'manthanlogisticspvtltd', 'Logistics Manthan']) {
    assert.match(top(q)?.name ?? '', /^Manthan Logistics (Private )?Limited$/, q);
  }
});

test('results never vanish while a full name is being typed', () => {
  for (const name of ['Manthan Logistics Private Limited', 'Bluepeak Infra India Limited', 'Vasundhra Steels Private Limited']) {
    for (let i = 1; i <= name.length; i++) {
      const r = search(name.slice(0, i));
      assert.equal(r.kind, 'name', name.slice(0, i));
      assert.ok(r.results.some((x) => x.company.name === name), name.slice(0, i));
    }
  }
});

test('a state or year narrows a shared name', () => {
  const r = search('Manthan Logistics Telangana 1997').results;
  assert.equal(r[0].company.number, 'U16488TG1997PTC100685');
  assert.ok(r.every((x) => x.company.state === 'Telangana' && x.company.year === '1997'));
});

test('famous names that are not in the list are not passed off as matches', () => {
  for (const q of ['Reliance', 'Tata', 'Infosys', 'Wipro', 'Zomato', 'Google', 'Adani', 'Mahindra', 'Bajaj', 'Flipkart', 'asdfgh', '!!!', '🙂', 'हिंदी', '999999']) {
    assert.ok(['none', 'general'].includes(search(q).kind), `${q} -> ${search(q).kind} ${brands(q)}`);
  }
});

test('when only some words match, it says which', () => {
  const r = search('Tata Steels');
  assert.equal(r.kind, 'partial');
  assert.deepEqual(r.unmatched, ['tata']);
});

test('a second word is never swallowed by the first', () => {
  assert.deepEqual(search('Bluepeak Restaurants').unmatched, ['restaurants']);
  assert.deepEqual(search('Kaveriya mumbai').unmatched, ['mumbai']);
  assert.ok(search('Manthan Logistics Kerala').results.every((r) => r.company.state === 'Kerala'));
  for (const { company } of search('Kaveriya Trading Karnataka').results) assert.equal(company.state, 'Karnataka');
});

test('odd input is safe and fast', () => {
  assert.equal(search('   ').kind, 'empty');
  assert.equal(search('private limited').kind, 'general');
  const started = performance.now();
  const r = search('Bluepeak Chemicals ' + 'x'.repeat(100000));
  assert.ok(r.cut);
  search('constructor __proto__ toString');
  assert.ok(performance.now() - started < 500);
});

test('filters combine, and counts match what a click would show', () => {
  const { results } = search('manthan');
  const { shown, statusCounts } = applyFilters(results, { state: 'Kerala', statuses: ['Active'] });
  assert.ok(shown.every((r) => r.company.state === 'Kerala' && r.company.status === 'Active'));
  assert.equal(shown.length, statusCounts.Active ?? 0);
});
