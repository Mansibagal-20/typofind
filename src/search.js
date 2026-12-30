// The search engine. Give it companies once, then ask it questions. It never touches the page,
// so the same file runs in the browser and in the tests.

import { words, compareWords, editDistance } from './text.js';

export const MAX_QUERY = 120;
const MAX_WORDS = 10;

// Words that say what form a company takes, not which company it is.
const LEGAL = { private: 'private', pvt: 'private', prv: 'private', pvtltd: 'private', p: 'private', limited: 'limited', ltd: 'limited', ldt: 'limited', lmt: 'limited', llp: 'llp' };
const FILLER = new Set(['the', 'and', 'of', 'company', 'co', 'ms', 'cin', 'formerly']);
const FULL_NUMBER = /[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}/;

function legalWord(word) {
  if (Object.hasOwn(LEGAL, word)) return LEGAL[word];
  if (word.length >= 5) for (const w of ['private', 'limited']) if (editDistance(word, w, 2) <= 2) return w;
  return null;
}

/** One spelling for legal endings, so "Pvt Ltd" and "Private Limited" compare as equal. */
const plainName = (name) => words(name).map((w) => legalWord(w) ?? w).join(' ');
const byName = new Intl.Collator('en').compare;

const nameWords = (name) => words(name).filter((w) => !legalWord(w));

export function createSearch(companies) {
  const records = companies.map((company) => ({
    company,
    current: nameWords(company.name),
    old: nameWords(company.oldName),
    place: words(company.state),
    plainCurrent: plainName(company.name),
    plainOld: plainName(company.oldName),
  }));
  // People misread 0/O and 1/I in company numbers, so compare with those treated as the same.
  const plainNumber = (s) => s.replace(/O/g, '0').replace(/I/g, '1');
  for (const r of records) r.number = plainNumber(r.company.number);

  const nameVocab = new Set(records.flatMap((r) => [...r.current, ...r.old]));
  const placeVocab = new Set(records.flatMap((r) => r.place));

  const nameCache = new Map(), placeCache = new Map();

  /** Known words that a typed word could mean. An exact word beats a guess, so guesses are only used without one. */
  function meanings(typed, vocab) {
    // Each keystroke repeats most of the last search, so remember recent words.
    const seen = vocab === nameVocab ? nameCache : placeCache;
    if (!seen.has(typed)) {
      if (seen.size > 500) seen.clear();
      seen.set(typed, findMeanings(typed, vocab));
    }
    return seen.get(typed);
  }

  function findMeanings(typed, vocab) {
    const hits = [];
    for (const known of vocab) {
      const m = compareWords(typed, known);
      if (m) hits.push([known, m]);
    }
    if (!hits.length) return new Map();
    const exact = hits.filter(([, m]) => m.kind === 'exact');
    if (exact.length) return new Map(exact);
    const starts = hits.filter(([, m]) => m.kind === 'start');
    if (starts.length) return new Map(starts);
    const best = Math.max(...hits.map(([, m]) => m.score));
    return new Map(hits.filter(([, m]) => m.score >= best - 0.1));
  }

  /** States are extra help, so only accept near-certain spellings of them. */
  const placeMeanings = (typed) => new Map([...meanings(typed, placeVocab)].filter(([, m]) => m.kind !== 'close' || m.score >= 0.82));

  const bestScore = (map) => Math.max(0, ...[...map.values()].map((m) => m.score));

  /** "bluepeakchemicals" -> [bluepeak, chemicals] */
  function splitGlued(word) {
    if (word.length < 7) return null;
    const known = (w) => nameVocab.has(w) || Object.hasOwn(LEGAL, w) && w.length > 1;
    const walk = (rest) => {
      if (!rest) return [];
      for (let n = rest.length; n >= 3; n--) {
        if (!known(rest.slice(0, n))) continue;
        const tail = walk(rest.slice(n));
        if (tail) return [rest.slice(0, n), ...tail];
      }
      return null;
    };
    const parts = walk(word);
    return parts && parts.length > 1 ? parts : null;
  }

  /** "blue peak" -> [bluepeak], when the two halves make a better match together. */
  function joinSplit(list) {
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const next = list[i + 1];
      // The joined word must need both halves: "bluepeakrestaurants" only starts with a known word.
      const joined = next && new Map([...meanings(list[i] + next, nameVocab)].filter(([known]) => known.length >= list[i].length + next.length - 2));
      if (next && !legalWord(list[i]) && !legalWord(next)) {
        const together = bestScore(joined);
        const apart = Math.min(bestScore(meanings(list[i], nameVocab)), bestScore(meanings(next, nameVocab)));
        if (together >= 0.8 && together > apart) { out.push(list[i] + next); i++; continue; }
      }
      out.push(list[i]);
    }
    return out;
  }

  function searchByNumber(typed) {
    const exact = [], partial = [], near = [];
    const wanted = plainNumber(typed);
    for (const { company, number } of records) {
      if (number === wanted) exact.push({ company, via: 'number', score: 1 });
      else if (number.includes(wanted)) partial.push({ company, via: 'number', score: number.endsWith(wanted) ? 0.9 : 0.8, part: typed });
    }
    // Nothing contains it, so look for a full number with up to three slips.
    if (!exact.length && !partial.length && wanted.length >= 17) {
      for (const { company, number } of records) {
        const edits = editDistance(wanted, number, 3);
        if (edits <= 3) near.push({ company, via: 'number', score: 0.7 - edits * 0.1, edits });
      }
    }
    const results = exact.length ? exact : partial.length ? partial : near;
    return { kind: results.length ? 'number' : 'none', close: !exact.length && !partial.length, results: sorted(results), typedNumber: true, unmatched: [], corrected: [] };
  }

  /** Score one name against the typed words. */
  function scoreName(tokens, list, record) {
    let got = 0, total = 0;
    const used = new Set(), missed = [];
    tokens.forEach((t, i) => {
      const weight = t.optional ? 0.15 : i === 0 ? 1.2 : 1;
      let best = 0, hit = null;
      for (const w of list) {
        const m = t.names.get(w);
        if (m && m.score > best) { best = m.score; hit = w; }
      }
      for (const w of record.place) {
        const m = t.places.get(w);
        if (m && m.score * 0.9 > best) { best = m.score * 0.9; hit = null; }
      }
      if (t.year && t.year === record.company.year) { best = 0.95; hit = null; }
      if (hit) used.add(hit);
      if (!best && !t.optional) missed.push(t.word);
      got += best * weight;
      total += weight;
    });
    // Words in the name that nobody typed make it a slightly weaker match. "India" hardly counts.
    const extra = list.reduce((n, w) => n + (used.has(w) ? 0 : w === 'india' ? 0.3 : 1), 0);
    return { score: got / total - 0.04 * extra, used, missed };
  }

  function searchByName(query) {
    let list = words(query.replace(/^m\s*\/\s*s\b/i, ' ')).flatMap((w) => (nameVocab.has(w) || legalWord(w) ? [w] : splitGlued(w) ?? [w]));
    list = joinSplit(list).slice(0, MAX_WORDS);

    const legal = new Set();
    let tokens = [];
    list.forEach((word, i) => {
      const form = nameVocab.has(word) || (word === 'p' && list.length === 1) ? null : legalWord(word);
      if (form) { legal.add(form); if (word === 'pvtltd') legal.add('limited'); return; }
      if (FILLER.has(word)) return;
      const last = i === list.length - 1 && i > 0;
      const halfTyped = last && ['private', 'limited', 'india'].some((w) => w.startsWith(word));
      tokens.push({
        word,
        names: meanings(word, nameVocab),
        places: word.length >= 4 ? placeMeanings(word) : new Map(),
        year: /^(19|20)\d\d$/.test(word) ? word : null,
        optional: word === 'india' || halfTyped,
      });
    });
    if (!tokens.length) return { kind: 'general', results: [], unmatched: [], corrected: [] };
    if (tokens.every((t) => t.optional)) tokens = tokens.map((t) => ({ ...t, optional: false }));

    const wantsForm = legal.has('private') ? 'Private' : legal.has('limited') ? 'Public' : null;
    const typedName = plainName(query);
    const saysIndia = /india/i.test(query);
    const brackets = /\(\s*india\s*\)/i.test(query);

    const scored = records.map((record) => {
      const now = scoreName(tokens, record.current, record);
      const before = record.old.length ? scoreName(tokens, record.old, record) : null;
      const useOld = before && (before.missed.length < now.missed.length || (before.missed.length === now.missed.length && before.score - 0.01 > now.score));
      const m = useOld ? before : now;
      const name = useOld ? record.company.oldName : record.company.name;
      let score = m.score - (useOld ? 0.01 : 0);
      // Small nudges that only settle near-ties: same legal form, same full name, same brackets.
      if (wantsForm) score += (wantsForm === 'Private') === /private|pvt/i.test(name) ? 0.004 : 0;
      if ((useOld ? record.plainOld : record.plainCurrent) === typedName) score += 0.002;
      if (saysIndia && name.includes('(India)') === brackets) score += 0.001;
      return { company: record.company, via: useOld ? 'old' : 'name', score, used: m.used, missed: m.missed };
    });

    const full = scored.filter((s) => !s.missed.length);
    if (full.length) return { kind: 'name', results: sorted(full), unmatched: [], corrected: corrections(tokens, full) };

    // No company has every word. Offer the closest ones, and say which words were dropped.
    const best = Math.max(...scored.map((s) => s.score));
    const partial = scored.filter((s) => s.used.size && s.score > best - 0.1);
    if (!partial.length) return { kind: 'none', results: [], unmatched: tokens.map((t) => t.word), corrected: [] };
    const matchedBy = (t) => partial.some((s) => !s.missed.includes(t.word));
    return { kind: 'partial', results: sorted(partial), matched: tokens.filter(matchedBy).map((t) => t.word), unmatched: tokens.filter((t) => !matchedBy(t)).map((t) => t.word), corrected: [] };
  }

  /** Which typed words we read as something else, so the page can say so. */
  function corrections(tokens, results) {
    const out = [];
    for (const t of tokens) {
      const kinds = [...t.names].filter(([w, m]) => m.kind === 'close' && results.some((r) => r.used.has(w)));
      if (kinds.length) out.push({ typed: t.word, read: kinds.map(([w]) => w) });
    }
    return out;
  }

  return function search(input) {
    const cleaned = input.replace(/\s+/g, ' ').trim();
    const query = cleaned.slice(0, MAX_QUERY);
    const base = { query, cut: cleaned.length > MAX_QUERY };
    if (!query) return { ...base, kind: 'empty', results: sorted(companies.map((company) => ({ company, via: 'all', score: 0 }))), unmatched: [], corrected: [] };

    const compact = query.toUpperCase().replace(/^\s*CIN\b/, '').replace(/[^A-Z0-9]/g, '');
    const inside = compact.match(FULL_NUMBER);
    if (inside) return { ...base, ...searchByNumber(inside[0]) };
    if (looksLikeNumber(compact)) return { ...base, ...searchByNumber(compact) };
    return { ...base, ...searchByName(query) };
  };
}

function looksLikeNumber(compact) {
  const digits = compact.replace(/\D/g, '').length;
  const letters = compact.length - digits;
  if (/^(19|20)\d\d$/.test(compact)) return false; // a year
  return digits >= 4 && letters <= 8 && digits >= letters;
}

/** Best first. Equal matches: same names together, active ones first, then oldest first. */
function sorted(results) {
  const active = (r) => (r.company.status === 'Active' ? 0 : 1);
  return results.sort((a, b) =>
    (Math.abs(b.score - a.score) > 1e-9 ? b.score - a.score : 0) ||
    byName(a.company.name, b.company.name) ||
    active(a) - active(b) ||
    byName(a.company.incorporated, b.company.incorporated));
}

/** Apply filters, and count what each filter option would give for this search. */
export function applyFilters(results, { state = '', statuses = [] } = {}) {
  const inState = (r) => !state || r.company.state === state;
  const inStatus = (r) => !statuses.length || statuses.includes(r.company.status);
  const count = (list, key) => list.reduce((n, r) => ({ ...n, [r.company[key]]: (n[r.company[key]] ?? 0) + 1 }), {});
  return {
    shown: results.filter((r) => inState(r) && inStatus(r)),
    stateCounts: count(results.filter(inStatus), 'state'),
    statusCounts: count(results.filter(inState), 'status'),
  };
}
