// Turns the CSV file into company records. Nothing here knows about searching or the page.

const REQUIRED = ['company_number', 'name', 'old_name', 'state', 'incorporated', 'status', 'paid_up_capital_inr'];

/** Parse CSV text into rows, including quoted fields with commas or line breaks. */
export function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c !== '\r') field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((v) => v.trim()));
}

export function toCompanies(text) {
  const [header, ...rows] = parseCsv(text);
  const at = Object.fromEntries((header ?? []).map((h, i) => [h.trim(), i]));
  const missing = REQUIRED.filter((c) => !(c in at));
  if (missing.length) throw new Error(`The company list is missing: ${missing.join(', ')}`);

  return rows.map((r) => {
    const get = (c) => (r[at[c]] ?? '').trim();
    const number = get('company_number').toUpperCase();
    return {
      number,
      name: get('name'),
      oldName: get('old_name'),
      state: get('state'),
      incorporated: get('incorporated'),
      year: get('incorporated').slice(0, 4),
      status: get('status'),
      capital: Number(get('paid_up_capital_inr')),
      type: /private limited$/i.test(get('name')) ? 'Private' : 'Public',
    };
  });
}

export async function loadCompanies(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Company list returned ${res.status}`);
  return toCompanies(await res.text());
}
