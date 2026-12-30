// Small text helpers: clean up what people type, and measure how alike two words are.

/** Lower-case words only. "M/s Blue-Peak (India) Pvt.Ltd." -> [m, s, blue, peak, india, pvt, ltd] */
export function words(text) {
  return text
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim().split(' ').filter(Boolean);
}

/**
 * A rough "sounds like" key for Indian names written in English, where one
 * name has many spellings: Vasundhara / Wasundara, Zephyrus / Zefirus.
 */
export function soundKey(word) {
  return word
    .replace(/ph/g, 'f').replace(/ck/g, 'k').replace(/c(?!h)/g, 'k').replace(/q/g, 'k').replace(/w/g, 'v').replace(/z/g, 'j')
    .replace(/([bcdgjkpst])h/g, '$1')
    .replace(/ee|ea|y/g, 'i').replace(/oo|ou/g, 'u').replace(/au/g, 'a')
    .replace(/(.)\1+/g, '$1');
}

/** Edits to turn a into b: add, drop, change a letter, or swap two neighbours. */
export function editDistance(a, b, limit = Infinity) {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let prev2 = [], prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let lowest = i;
    // Only cells near the diagonal can stay within the limit, so skip the rest.
    const from = Math.max(1, i - limit), to = Math.min(b.length, i + limit);
    for (let j = 1; j < from; j++) row[j] = Infinity;
    for (let j = to + 1; j <= b.length; j++) row[j] = Infinity;
    for (let j = from; j <= to; j++) {
      const change = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + change);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], prev2[j - 2] + 1);
      if (row[j] < lowest) lowest = row[j];
    }
    if (lowest > limit + 1) return limit + 1; // already too different
    prev2 = prev; prev = row;
  }
  return prev[b.length];
}

/** How many wrong letters we forgive. Short words get none: one letter changes their meaning. */
export const allowedEdits = (length) => (length < 4 ? 0 : length < 6 ? 1 : length < 9 ? 2 : 3);

/**
 * How well a typed word matches a known word, 0 to 1.
 * kind: exact > sound > start (still typing) > close (spelling mistake).
 */
export function compareWords(typed, known) {
  if (typed === known) return { score: 1, kind: 'exact' };
  if (known.startsWith(typed)) return { score: 0.9 + 0.05 * (typed.length / known.length), kind: 'start' };
  if (known.length >= 5 && typed.startsWith(known)) return { score: 0.88, kind: 'start' }; // infrastructure -> infra
  if (typed.length < 4) return null;

  const a = soundKey(typed), b = soundKey(known);
  if (a === b) return { score: 0.94, kind: 'close' };

  const limit = allowedEdits(typed.length);
  const edits = Math.min(editDistance(typed, known, limit), editDistance(a, b, limit));
  const sameStart = a[0] === b[0];
  if (edits <= limit && (sameStart || edits === 1)) return { score: 0.9 - 0.08 * edits - (sameStart ? 0 : 0.05), kind: 'close' };

  // A mistake in a word that is still being typed: "vasand" on the way to "vasundhra".
  if (typed.length >= 5 && sameStart) {
    if (a.length >= 4 && b.startsWith(a)) return { score: 0.86, kind: 'close' };
    const start = editDistance(a, b.slice(0, a.length), 1);
    if (a.length >= 5 && start <= 1) return { score: 0.72, kind: 'close' };
  }
  return null;
}
