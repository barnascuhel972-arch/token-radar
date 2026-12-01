import io,re
p='lib/model.ts'
s=open(p).read()

BLOCK = '''/**
 * An out-of-sample check of the peer multiple: the one part of the model a single snapshot can test.
 *
 * Every protocol whose token already trades is one observation of market cap over TVL. The check puts
 * each of them in one half by a hash of its slug, so the split is reproducible and unrelated to order,
 * to size and to which category a protocol sits in. It fits each category's multiple on one half, then
 * scores that multiple on the other half against the same fit making a single multiple for everything.
 * The error is a factor: 2.0 means the prediction was, typically, twice or half the market cap.
 *
 * The growth and maturity multipliers are NOT tested here, and the dashboard says so: one snapshot
 * carries no history, so there is nothing to test them against.
 */
export interface ModelCheck {
  live_count: number;
  fit_count: number;
  test_count: number;
  category_factor: number;
  global_factor: number;
  better_share: number;
  categories_fitted: number;
}

/** FNV-1a over a slug: the split's only input, so it is reproducible and unrelated to the data. */
function foldSlug(slug: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < slug.length; i++) {
    h ^= slug.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/** The median of a non-empty list; 0 for an empty one. */
function medianOf(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

export function modelCheck(snapshot: Snapshot, model: ModelConstants = MODEL): ModelCheck {
  const live = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  const fit: SnapshotProtocol[] = [];
  const test: SnapshotProtocol[] = [];
  for (const p of live) (foldSlug(p.slug) & 1 ? test : fit).push(p);
  const ratio = (p: SnapshotProtocol): number => (p.mcap_usd as number) / p.tvl_usd;
  const clamp = (x: number): number => Math.min(model.multiple_ceiling, Math.max(model.multiple_floor, x));

  const fitByCategory = new Map<string, number[]>();
  for (const p of fit) {
    const key = p.category ?? 'Other';
    const list = fitByCategory.get(key);
    if (list === undefined) fitByCategory.set(key, [ratio(p)]);
    else list.push(ratio(p));
  }
  const globalFit = clamp(medianOf(fit.map(ratio)));
  const fitted = new Map<string, number>();
  let categoriesFitted = 0;
  for (const [key, list] of fitByCategory) {
    if (list.length < model.min_comparables) continue;
    fitted.set(key, clamp(medianOf(list)));
    categoriesFitted++;
  }

  const catErrors: number[] = [];
  const globErrors: number[] = [];
  let catBetter = 0;
  for (const p of test) {
    const actual = p.mcap_usd as number;
    const catMult = fitted.get(p.category ?? 'Other') ?? globalFit;
    const catPred = p.tvl_usd * catMult;
    const globPred = p.tvl_usd * globalFit;
    const catErr = Math.max(catPred / actual, actual / catPred);
    const globErr = Math.max(globPred / actual, actual / globPred);
    catErrors.push(catErr);
    globErrors.push(globErr);
    if (catErr < globErr) catBetter++;
  }
  return {
    live_count: live.length,
    fit_count: fit.length,
    test_count: test.length,
    category_factor: Math.round(medianOf(catErrors) * 10) / 10,
    global_factor: Math.round(medianOf(globErrors) * 10) / 10,
    better_share: test.length === 0 ? 0 : Math.round((catBetter / test.length) * 100) / 100,
    categories_fitted: categoriesFitted,
  };
}

'''

anchor = "/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */"
assert s.count(anchor)==1
s = s.replace(anchor, BLOCK + anchor)

# RadarData gains the check
s = s.replace("""  rows: RadarRow[];
  live: LiveRow[];
}""", """  rows: RadarRow[];
  live: LiveRow[];
  check: ModelCheck;
}""", 1)

# buildRadar fills it
s = s.replace("""    rows: board.map((row) => ({ ...radarRow(row), watchlisted: snapshot.watchlist.includes(row.slug) })),
    live,
  };""", """    rows: board.map((row) => ({ ...radarRow(row), watchlisted: snapshot.watchlist.includes(row.slug) })),
    live,
    check: modelCheck(snapshot, model),
  };""", 1)

open(p,'w').write(s)
print('ok', len(s))
