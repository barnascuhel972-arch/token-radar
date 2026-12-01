p='lib/model.ts'
s=open(p).read()
start = s.index('/**\n * An out-of-sample check of the peer multiple')
end = s.index("/** DefiLlama's version-marker rule")
NEW = '''/**
 * An out-of-sample check of the peer multiple: the one part of the model a single snapshot can test.
 *
 * Every protocol whose token already trades is one observation of market cap over TVL. The check puts
 * each in one half by a hash of its slug, so the split is reproducible and unrelated to order, to size
 * and to category. Fold A fits each category's multiple on one half and scores it on the other, against
 * the same fit making one multiple for the whole set; fold B swaps the halves, so a result that is only
 * the luck of one split shows up as the two folds disagreeing. The error is a factor: 2.0 means the
 * prediction was, typically, twice or half the protocol's market cap.
 *
 * A category's own median barely beats one multiple for everything, and not in both folds: the honest
 * reading is that the peer multiple ranks well and forecasts poorly, and the page says exactly that.
 * The growth and maturity multipliers are not tested here: one snapshot carries no history to test them.
 */
export interface CheckFold {
  fit_count: number;
  test_count: number;
  category_factor: number;
  global_factor: number;
}

export interface ModelCheck {
  live_count: number;
  folds: CheckFold[];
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

/** The median of a list; 0 for an empty one. */
function medianOf(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** One fold: fit on the half whose parity is `fitParity`, score the other half. */
function checkFold(live: SnapshotProtocol[], model: ModelConstants, fitParity: number): CheckFold {
  const ratio = (p: SnapshotProtocol): number => (p.mcap_usd as number) / p.tvl_usd;
  const clamp = (x: number): number => Math.min(model.multiple_ceiling, Math.max(model.multiple_floor, x));
  const fit = live.filter((p) => (foldSlug(p.slug) & 1) === fitParity);
  const test = live.filter((p) => (foldSlug(p.slug) & 1) !== fitParity);
  const byCategory = new Map<string, number[]>();
  for (const p of fit) {
    const key = p.category ?? 'Other';
    const list = byCategory.get(key);
    if (list === undefined) byCategory.set(key, [ratio(p)]);
    else list.push(ratio(p));
  }
  const globalMultiple = clamp(medianOf(fit.map(ratio)));
  const fitted = new Map<string, number>();
  for (const [key, list] of byCategory) {
    if (list.length >= model.min_comparables) fitted.set(key, clamp(medianOf(list)));
  }
  const catErrors: number[] = [];
  const globErrors: number[] = [];
  for (const p of test) {
    const actual = p.mcap_usd as number;
    const catPred = p.tvl_usd * (fitted.get(p.category ?? 'Other') ?? globalMultiple);
    const globPred = p.tvl_usd * globalMultiple;
    catErrors.push(Math.max(catPred / actual, actual / catPred));
    globErrors.push(Math.max(globPred / actual, actual / globPred));
  }
  const round1 = (x: number): number => Math.round(x * 10) / 10;
  return {
    fit_count: fit.length,
    test_count: test.length,
    category_factor: round1(medianOf(catErrors)),
    global_factor: round1(medianOf(globErrors)),
  };
}

export function modelCheck(snapshot: Snapshot, model: ModelConstants = MODEL): ModelCheck {
  const live = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  return {
    live_count: live.length,
    folds: [checkFold(live, model, 0), checkFold(live, model, 1)],
  };
}

'''
s = s[:start] + NEW + s[end:]
open(p,'w').write(s)
print('rewritten', len(s))
