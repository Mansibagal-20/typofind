// The page: reads what the visitor types and picks, asks the search engine, and draws the answer.

import { loadCompanies } from './data.js';
import { createSearch, applyFilters, MAX_QUERY } from './search.js';
import { words } from './text.js';

const PAGE = 25;
const STATUSES = ['Active', 'Strike Off', 'Under Liquidation', 'Amalgamated'];
const $ = (id) => document.getElementById(id);
const input = $('q');

let search, states = [];
const sameName = new Map(); // registered name -> how many companies have it
let view = { state: '', statuses: [], limit: PAGE };

// --- Small helpers -------------------------------------------------------------------------

/** Build an element. Text is always added as text, never as HTML, so typed input cannot run. */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...children.filter((c) => c != null && c !== false));
  return node;
}
const quote = (s) => `“${s.length > 60 ? `${s.slice(0, 60).trimEnd()}…` : s}”`;
const listOf = (items, join = 'and') => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} ${join} ${items.at(-1)}`);
const companiesText = (n) => `${n.toLocaleString('en-IN')} ${n === 1 ? 'company' : 'companies'}`;
const dateText = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const trim = (n) => Number(n.toFixed(2)).toString();
const rupees = (n) => (n >= 1e7 ? `₹${trim(n / 1e7)} crore` : n >= 1e5 ? `₹${trim(n / 1e5)} lakh` : `₹${n.toLocaleString('en-IN')}`);

function icon(path) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = path; // fixed strings below, never user input
  return svg;
}
const COPY = '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4V6a2 2 0 0 1 2-2h9v1"/>';

// --- Results -------------------------------------------------------------------------------

function highlightName(name, used) {
  if (!used?.size) return [name];
  return name.split(/(\s+)/).map((part) => (used.has(words(part)[0]) ? el('mark', {}, part) : part));
}

function highlightNumber(number, part) {
  const at = part ? number.replace(/O/g, '0').replace(/I/g, '1').indexOf(part.replace(/O/g, '0').replace(/I/g, '1')) : -1;
  return at < 0 ? [number] : [number.slice(0, at), el('mark', {}, number.slice(at, at + part.length)), number.slice(at + part.length)];
}

function copyButton(number) {
  const label = el('span', { role: 'status' });
  return el('button', {
    type: 'button', class: 'copy', 'aria-label': `Copy company number ${number}`, title: 'Copy number',
    onclick: async () => {
      try { await navigator.clipboard.writeText(number); label.textContent = 'Copied'; }
      catch { label.textContent = 'Could not copy'; }
      setTimeout(() => { label.textContent = ''; }, 1600);
    },
  }, icon(COPY), label);
}

function fact(label, value, props = {}) {
  return el('div', props, el('dt', {}, label), el('dd', {}, value));
}

/** One company on screen can still share its name with others that the search or filters left out. */
function twinsNote(name) {
  const others = sameName.get(name) - 1;
  if (!others) return null;
  return el('button', { type: 'button', class: 'link twins-note', onclick: () => { resetFilters(); setQuery(name); scrollToTop(); } },
    others === 1 ? 'Another company has this exact name' : `${others} other companies have this exact name`);
}

function companyRow({ company: c, via, used, part }, { showName }) {
  return el('article', { class: 'item' },
    el('div', {},
      showName && el('h2', { class: 'name' }, ...highlightName(c.name, via === 'name' && used)),
      el('div', { class: 'number' }, el('span', {}, ...highlightNumber(c.number, part)), copyButton(c.number)),
      c.oldName && el('p', { class: via === 'old' ? 'old hit' : 'old' }, 'Old name: ', ...highlightName(c.oldName, via === 'old' && used)),
      showName && twinsNote(c.name)),
    el('dl', { class: 'facts' },
      fact('State', c.state),
      fact('Incorporated', dateText(c.incorporated)),
      fact('Type', c.type),
      fact('Paid-up capital', rupees(c.capital)),
      fact('Status', el('span', { class: 'status', 'data-s': c.status }, c.status), { class: 'wide' })));
}

/** Put neighbours with the very same registered name into one group. */
function groupByName(results) {
  const groups = [];
  for (const r of results) {
    const last = groups.at(-1);
    if (last && last[0].company.name === r.company.name) last.push(r);
    else groups.push([r]);
  }
  return groups;
}

function drawResults(shown) {
  const list = $('results');
  list.replaceChildren();
  let drawn = 0;
  for (const group of groupByName(shown)) {
    if (drawn >= view.limit) break;
    drawn += group.length;
    if (group.length === 1) { list.append(el('li', {}, companyRow(group[0], { showName: true }))); continue; }
    const used = group.find((r) => r.via === 'name')?.used;
    const all = sameName.get(group[0].company.name);
    const howMany = group.length < all ? `Showing ${group.length} of the ${all}` : `${group.length} different`;
    list.append(el('li', { class: 'group' }, el('section', { class: 'twins' },
      el('h2', { class: 'name' }, ...highlightName(group[0].company.name, used)),
      el('p', {}, `${howMany} companies ${group.length < all ? 'with' : 'have'} this exact name. Compare the state, date and number.`),
      el('ol', {}, ...group.map((r) => el('li', {}, companyRow(r, { showName: false })))))));
  }
  $('columns').hidden = !shown.length;
  const left = shown.length - drawn;
  $('more').hidden = left <= 0;
  $('more').textContent = `Show ${Math.min(left, PAGE)} more`;
}

// --- Messages ------------------------------------------------------------------------------

const filterText = () => [view.statuses.length && listOf(view.statuses, 'or'), view.state && `in ${view.state}`].filter(Boolean).join(' ');

/** The line above the results: how many, and why these ones. */
function describe(found, shown) {
  const n = companiesText(shown.length);
  const q = quote(found.query);
  const filtered = filterText() ? `, ${filterText()}` : '';
  const verb = shown.length === 1 ? 'matches' : 'match';
  const lines = [];

  if (found.kind === 'empty') lines.push(filtered ? `${n}${filtered}` : `All ${n}, A to Z`);
  else if (found.kind === 'partial') lines.push(`No company matches all of ${q}`);
  else if (found.kind === 'number' && found.close) lines.push('No company has that exact number');
  else lines.push(`${n} ${verb} ${q}${filtered}`);

  if (found.kind === 'partial') {
    lines.push(found.unmatched.length
      ? `Nothing here matches ${listOf(found.unmatched.map(quote), 'or')}. Showing ${n} that ${verb} ${listOf(found.matched.map(quote))}${filtered}.`
      : `Those words don’t appear together in one company. Showing the ${n} that ${shown.length === 1 ? 'comes' : 'come'} closest${filtered}.`);
  } else if (found.close) {
    lines.push(`Showing ${n} with a nearly identical number${filtered}. Check it character by character.`);
  } else if (found.corrected.length) {
    lines.push(`Showing close spellings: ${found.corrected.map((c) => `${listOf(c.read.slice(0, 3).map((w) => w[0].toUpperCase() + w.slice(1)), 'or')} for ${quote(c.typed)}`).join(', ')}.`);
  }

  const old = shown.filter((r) => r.via === 'old').length;
  if (old && found.kind === 'name') {
    lines.push(old === shown.length
      ? `${old === 1 ? 'This company has' : 'These companies have'} changed name since. We matched the old name.`
      : `${old} of these matched on an old name.`);
  }
  if (found.cut) lines.push(`That was very long, so we searched the first ${MAX_QUERY} characters.`);
  return lines;
}

function blankPanel(found) {
  const q = quote(found.query);
  const tips = (...items) => el('ul', {}, ...items.map((t) => el('li', {}, t)));
  const clearSearch = el('button', { type: 'button', onclick: () => { setQuery(''); input.focus(); } }, 'Clear search');

  if (found.results.length) { // the filters are hiding matches
    return el('div', { class: 'blank' },
      el('h2', {}, found.kind === 'empty' ? `No companies are ${filterText()}` : `No match for ${q} is ${filterText()}`),
      el('p', {}, `${companiesText(found.results.length)} ${found.results.length === 1 ? 'is' : 'are'} hidden by your filters.`),
      el('div', { class: 'actions' }, el('button', { type: 'button', onclick: clearFilters }, 'Clear filters')));
  }
  if (found.kind === 'general') {
    return el('div', { class: 'blank' },
      el('h2', {}, `${q} is too general to search`),
      el('p', {}, 'Add a word that is special to the company, such as “Manthan” or “Bluepeak”.'),
      el('div', { class: 'actions' }, clearSearch));
  }
  return el('div', { class: 'blank' },
    el('h2', {}, `No company matches ${q}`),
    found.typedNumber
      ? tips('A full company number has 21 characters, like U16488TG1997PTC100685.', 'Try only the last six digits.', 'Or search by the company’s name.')
      : tips('Try only the first word of the name.', 'Try an older name, if the company has changed it.', 'Try the company number, printed on its letterhead and invoices.'),
    found.cut && el('p', {}, `That was very long, so we searched the first ${MAX_QUERY} characters.`),
    el('div', { class: 'actions' }, clearSearch));
}

// --- Filters -------------------------------------------------------------------------------

function drawFilters({ stateCounts, statusCounts }) {
  const all = Object.values(stateCounts).reduce((a, b) => a + b, 0);
  $('state').replaceChildren(
    el('option', { value: '' }, `All states (${all})`),
    ...states.map((s) => el('option', { value: s }, `${s} (${stateCounts[s] ?? 0})`)));
  $('state').value = view.state;
  for (const box of $('statuses').querySelectorAll('input')) {
    box.checked = view.statuses.includes(box.value);
    box.nextElementSibling.lastElementChild.textContent = statusCounts[box.value] ?? 0;
  }
  $('reset').hidden = !view.state && !view.statuses.length;
}

function resetFilters() {
  view = { state: '', statuses: [], limit: PAGE };
}

function clearFilters() {
  resetFilters();
  draw();
  input.focus({ preventScroll: true });
}

// --- Putting it together -------------------------------------------------------------------

function draw() {
  if (!search) return;
  const found = search(input.value);
  const { shown, ...counts } = applyFilters(found.results, view);
  $('clear').hidden = !input.value;
  $('examples').hidden = found.kind !== 'empty';
  $('filters').hidden = !found.results.length;
  drawFilters(counts);
  drawResults(shown);
  $('summary').replaceChildren(...(shown.length
    ? describe(found, shown).map((line, i) => el('p', { class: i ? 'note' : 'count' }, line))
    : [blankPanel(found)]));
  saveToAddress();
}

/** New results start at the top, even if the visitor had scrolled down the old ones. */
function scrollToTop() {
  const top = $('intro').offsetTop + $('intro').offsetHeight;
  if (window.scrollY > top) window.scrollTo({ top });
}

function setQuery(text) {
  input.value = text;
  view.limit = PAGE;
  draw();
}

/** Keep the search in the address bar, so it can be shared, bookmarked and reloaded. */
function saveToAddress() {
  const p = new URLSearchParams();
  const q = input.value.trim().slice(0, MAX_QUERY + 1);
  if (q) p.set('q', q);
  if (view.state) p.set('state', view.state);
  for (const s of view.statuses) p.append('status', s);
  const next = p.size ? `?${p}` : location.pathname;
  try { history.replaceState(null, '', next); } catch { /* Safari limits how often this may run */ }
}

function readAddress() {
  const p = new URLSearchParams(location.search);
  if (!input.value) input.value = p.get('q') ?? '';
  view.state = states.includes(p.get('state')) ? p.get('state') : '';
  view.statuses = STATUSES.filter((s) => p.getAll('status').includes(s));
}

function listen() {
  input.addEventListener('input', () => { view.limit = PAGE; draw(); scrollToTop(); });
  $('form').addEventListener('submit', (e) => { e.preventDefault(); input.blur(); });
  $('clear').addEventListener('click', () => { setQuery(''); input.focus(); });
  $('examples').addEventListener('click', (e) => { if (e.target.dataset.q) setQuery(e.target.dataset.q); });
  $('state').addEventListener('change', (e) => { view.state = e.target.value; view.limit = PAGE; draw(); });
  $('statuses').addEventListener('change', () => {
    view.statuses = [...$('statuses').querySelectorAll('input:checked')].map((b) => b.value);
    view.limit = PAGE;
    draw();
  });
  $('reset').addEventListener('click', clearFilters);
  $('more').addEventListener('click', () => { view.limit += PAGE; draw(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.target.closest('input, select')) { e.preventDefault(); input.select(); }
  });
}

async function start() {
  $('summary').replaceChildren(el('p', { class: 'count' }, 'Loading companies…'));
  try {
    const companies = await loadCompanies('data/companies.csv');
    search = createSearch(companies);
    states = [...new Set(companies.map((c) => c.state))].sort();
    for (const c of companies) sameName.set(c.name, (sameName.get(c.name) ?? 0) + 1);
    readAddress();
    draw();
    if (matchMedia('(pointer: fine)').matches) input.focus({ preventScroll: true });
  } catch (error) {
    console.error(error);
    $('summary').replaceChildren(el('div', { class: 'blank' },
      el('h2', {}, 'The company list didn’t load'),
      el('p', {}, 'Check your internet connection, then try again.'),
      el('div', { class: 'actions' }, el('button', { type: 'button', onclick: start }, 'Try again'))));
  }
}

$('statuses').append(...STATUSES.map((s) => el('label', { class: 'chip' },
  el('input', { type: 'checkbox', value: s }), el('span', {}, s, el('small', {})))));
listen();
start();
