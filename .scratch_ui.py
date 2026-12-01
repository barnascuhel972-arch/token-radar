# 1) app.js: a holdout strip rendered from DATA.check
p='dashboard/app.js'
s=open(p).read()
anchor = """  function toolbar(count) {"""
assert s.count(anchor)==1
BLOCK = """  /**
   * The held-out check: the model's own error bar, computed from the snapshot rather than typed in.
   * Every live-token protocol is split by a hash of its slug into two folds; each fold fits the peer
   * multiple on one half and scores it on the other. The strip states what the check found, including
   * the part that is not flattering: a category's own median does not reliably beat one multiple for
   * the whole set, so the implied value is a rank, not a forecast. Change the snapshot and every
   * number here moves with it.
   */
  function holdout() {
    var c = DATA.check;
    if (!c || !c.folds || !c.folds.length) return '';
    var folds = c.folds.map(function (f, i) {
      return '<span class="hfold"><span class="hname">fold ' + (i === 0 ? 'A' : 'B') + '</span>' +
        '<span class="hsub">fit ' + f.fit_count + ' · score ' + f.test_count + '</span>' +
        'category <b>' + f.category_factor.toFixed(1) + '×</b>' +
        'one multiple <b>' + f.global_factor.toFixed(1) + '×</b></span>';
    }).join('');
    return (
      '<div class="holdout">' +
        '<span class="ititle">held-out check</span>' +
        '<span class="hnote">' + whole.format(c.live_count) + ' live peers, split by slug hash</span>' +
        folds +
        '<span class="hread">implied value is a rank, not a forecast</span>' +
      '</div>'
    );
  }

  function toolbar(count) {"""
s = s.replace(anchor, BLOCK, 1)
s = s.replace("      integrity()\n    );\n  }", "      integrity() +\n      holdout()\n    );\n  }", 1)
open(p,'w').write(s)

# 2) app.css: the strip's look
p='dashboard/app.css'
c=open(p).read()
anchor2 = "/* ---------- farm economics ---------- */"
assert c.count(anchor2)==1
CSS = """/* ---------- held-out check ---------- */

.holdout {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px 14px;
  padding: 2px 28px 6px;
  font-size: 11.5px;
  color: var(--muted);
}
.holdout .hnote {
  color: var(--faint);
}
.holdout .hfold {
  font-family: var(--mono);
  font-size: 11px;
  color: var(--muted);
  border-left: 1px solid var(--line);
  padding-left: 12px;
}
.holdout .hfold .hname {
  color: var(--blue);
  margin-right: 6px;
}
.holdout .hfold .hsub {
  color: var(--faint);
  margin-right: 8px;
}
.holdout .hfold b {
  color: var(--text);
  font-weight: 600;
  margin-right: 8px;
}
.holdout .hread {
  color: var(--amber);
}

"""
c = c.replace(anchor2, CSS + anchor2, 1)
open(p,'w').write(c)
print('ui ok')
