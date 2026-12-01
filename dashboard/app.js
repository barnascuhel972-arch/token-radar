// Token Launch Radar — the dashboard's behaviour. It reads window.RADAR (data.js, written beside
// dashboard/ by main.ts from the same board.json the gate checks) and renders:
//
//   1. the header: when the snapshot was taken, where it came from and which model version ran;
//   2. five headline figures about the field the radar covers;
//   3. a sortable, filterable board — every pre-token protocol the model ranked, the watchlist floor
//      first, the early radar below it — and, on the second tab, the protocols whose token already
//      trades, which are the comparables the value model is calibrated on;
//   4. a detail view for the selected protocol: the four factors that make its number, and its plan.
//
// No network: every byte on the page comes from data.js. No framework: the DOM is built once per
// render from the same row objects board.json holds, so a screenshot and the code cannot disagree.
(function () {
  'use strict';

  var DATA = window.RADAR;
  var app = document.getElementById('app');
  if (!app) return;
  if (!DATA) {
    app.innerHTML = '<p class="empty">data.js did not load: the page is inert without it.</p>';
    return;
  }

  // ---------- formatting ----------

  var compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
  var whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

  function usd(n) {
    if (n === null || n === undefined) return '—';
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(n >= 1e8 ? 0 : 1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(0) + 'k';
    return '$' + whole.format(n);
  }
  function usdExact(n) {
    return n === null || n === undefined ? '—' : '$' + whole.format(Math.round(n));
  }
  // change_7d is already a percentage in the snapshot (-6.56 means -6.56%), so it is shown as it
  // is stored: multiplying here would print -656% for a six and a half percent drawdown.
  function pct(x) {
    if (x === null || x === undefined) return '—';
    return (x > 0 ? '+' : '') + x.toFixed(1) + '%';
  }
  function pctClass(x) {
    if (x === null || x === undefined) return 'flat';
    if (x > 0.5) return 'up';
    if (x < -0.5) return 'down';
    return 'flat';
  }
  function age(days) {
    if (days === null || days === undefined) return '—';
    if (days >= 730) return (days / 365).toFixed(1) + 'y';
    if (days >= 60) return Math.round(days / 30) + 'mo';
    return days + 'd';
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // ---------- the field ----------

  var rows = DATA.rows || [];
  var live = DATA.live || [];
  var categories = unique(rows.concat(live).map(function (r) { return r.category; }));
  var chains = unique(
    rows.concat(live).reduce(function (acc, r) { return acc.concat(r.chains || []); }, [])
  );
  var maxImplied = rows.reduce(function (m, r) { return Math.max(m, r.implied_value_usd); }, 1);
  var totalImplied = rows.reduce(function (s, r) { return s + r.implied_value_usd; }, 0);
  var tvls = rows.map(function (r) { return r.tvl_usd; }).sort(function (a, b) { return a - b; });
  var medianTvl = tvls.length ? tvls[tvls.length >> 1] : 0;
  var ratios = live
    .filter(function (r) { return r.mcap_usd && r.tvl_usd; })
    .map(function (r) { return r.mcap_usd / r.tvl_usd; })
    .sort(function (a, b) { return a - b; });
  var medianMultiple = ratios.length ? ratios[ratios.length >> 1] : 0;

  function unique(list) {
    var seen = Object.create(null);
    var out = [];
    list.forEach(function (v) {
      if (v === null || v === undefined || v === '') return;
      if (seen[v]) return;
      seen[v] = 1;
      out.push(v);
    });
    return out.sort();
  }

  var state = {
    tab: 'pre-token', // 'pre-token' | 'live'
    q: '',
    category: 'all',
    chain: 'all',
    watchlistOnly: false,
    sort: 'implied',
    dir: -1,
    selected: rows.length ? rows[0].slug : null
  };

  // ---------- filtering ----------

  function matches(row) {
    if (state.category !== 'all' && row.category !== state.category) return false;
    if (state.chain !== 'all' && (row.chains || []).indexOf(state.chain) === -1) return false;
    if (state.watchlistOnly && !row.watchlisted) return false;
    if (state.q) {
      var q = state.q.toLowerCase();
      var hay = (row.name + ' ' + (row.category || '') + ' ' + (row.chains || []).join(' ')).toLowerCase();
      if (hay.indexOf(q) === -1) return false;
    }
    return true;
  }

  var SORT = {
    rank: function (r) { return r.rank; },
    name: function (r) { return r.name.toLowerCase(); },
    tvl: function (r) { return r.tvl_usd; },
    change: function (r) { return r.change_7d === null ? -Infinity : r.change_7d; },
    age: function (r) { return r.age_days === null ? -1 : r.age_days; },
    implied: function (r) { return r.implied_value_usd; }
  };

  function visibleRows() {
    var out = rows.filter(matches);
    var key = SORT[state.sort] || SORT.implied;
    out.sort(function (a, b) {
      var x = key(a);
      var y = key(b);
      if (x === y) return a.rank - b.rank;
      return x < y ? -state.dir : state.dir;
    });
    return out;
  }

  function visibleLive() {
    var q = state.q.toLowerCase();
    return live.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) === -1) return false;
      if (!q) return true;
      return (r.name + ' ' + (r.category || '') + ' ' + (r.chains || []).join(' ')).toLowerCase().indexOf(q) !== -1;
    });
  }

  // ---------- render ----------

  function header() {
    var model = DATA.model || {};
    return (
      '<header class="top">' +
        '<div class="mark" aria-hidden="true"></div>' +
        '<div class="titles">' +
          '<h1>Token Launch Radar</h1>' +
          '<p>Protocols that record no token, ranked by what their launch could be worth' +
            '<span class="dot">·</span>snapshot as of ' + esc(DATA.as_of) +
            '<span class="dot">·</span>source: ' + esc(DATA.source) + '</p>' +
        '</div>' +
        '<div class="top-right">' +
          '<span class="chip"><span class="led"></span>model ' + esc(DATA.model_version) + '</span>' +
          '<span class="chip small">value = TVL × peer multiple × momentum × age</span>' +
        '</div>' +
      '</header>' +
      '<section class="stats">' +
        stat('Watchlist', whole.format(DATA.watchlist_size), 'pre-token, TVL ≥ ' + usd(DATA.floor_usd), false) +
        stat('Ranked here', whole.format(DATA.board_size), DATA.early_size + ' found below the floor', false) +
        stat('Implied value', usd(totalImplied), 'sum over the ranked board', true) +
        stat('Median TVL', usd(medianTvl), 'of a ranked protocol', false) +
        stat('Live peers', whole.format(DATA.live_size), 'median FDV/TVL ' + medianMultiple.toFixed(2) + '×', false) +
      '</section>' +
      integrity() +
      holdout()
    );
  }

  function stat(k, v, s, accent) {
    return (
      '<div class="stat' + (accent ? ' accent' : '') + '">' +
        '<div class="k">' + esc(k) + '</div>' +
        '<div class="v">' + esc(v) + '</div>' +
        '<div class="s">' + esc(s) + '</div>' +
      '</div>'
    );
  }

  /**
   * The integrity strip: the four facts the board is held to, recomputed in the page from the same
   * rows the table shows. If the data ever stopped satisfying one, the page would say so instead of
   * claiming a check it cannot make.
   */
  function integrity() {
    var covered = rows.filter(function (r) { return r.watchlisted; }).length;
    var ranks = rows.map(function (r) { return r.rank; }).sort(function (a, b) { return a - b; });
    var contiguous = ranks.length > 0 && ranks.every(function (v, i) { return v === i + 1; });
    var byRank = rows.slice().sort(function (a, b) { return a.rank - b.rank; });
    var monotone = byRank.every(function (r, i) {
      return i === 0 || byRank[i - 1].implied_value_usd >= r.implied_value_usd;
    });
    var checks = [
      [covered === DATA.watchlist_size, 'watchlist ' + covered + '/' + DATA.watchlist_size],
      [contiguous, 'ranks 1–' + rows.length + ' contiguous'],
      [monotone, 'implied values fall with rank'],
      [rows.length >= 100, rows.length + ' rows ranked by implied value']
    ];
    return (
      '<div class="integrity">' +
      '<span class="ititle">self-check</span>' +
      checks
        .map(function (c) {
          return '<span class="' + (c[0] ? 'iok' : 'ibad') + '">' + (c[0] ? '✓ ' : '✗ ') + esc(c[1]) + '</span>';
        })
        .join('') +
      '</div>'
    );
  }

  /**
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

  function toolbar(count) {
    var opts = function (list, current) {
      return list
        .map(function (v) {
          return '<option value="' + esc(v) + '"' + (v === current ? ' selected' : '') + '>' + esc(v) + '</option>';
        })
        .join('');
    };
    return (
      '<div class="toolbar">' +
        '<div class="tabs" role="tablist">' +
          '<button role="tab" aria-selected="' + (state.tab === 'pre-token') + '" data-tab="pre-token">Pre-token</button>' +
          '<button role="tab" aria-selected="' + (state.tab === 'live') + '" data-tab="live">Live token</button>' +
        '</div>' +
        '<label class="search"><span class="glyph">/</span>' +
          '<input id="q" type="search" placeholder="Filter by name, category or chain" value="' + esc(state.q) + '">' +
        '</label>' +
        '<select id="category"><option value="all">All categories</option>' + opts(categories, state.category) + '</select>' +
        '<select id="chain"><option value="all">All chains</option>' + opts(chains, state.chain) + '</select>' +
        (state.tab === 'pre-token'
          ? '<label class="toggle"><input id="wl" type="checkbox"' + (state.watchlistOnly ? ' checked' : '') + '>Watchlist only</label>'
          : '') +
        '<span class="count">' + count + ' shown</span>' +
      '</div>'
    );
  }

  function boardTable(list) {
    if (!list.length) return '<p class="empty">No protocol matches these filters.</p>';
    var head = [
      ['rank', 'Rank', ''],
      ['name', 'Protocol', 'left'],
      ['tvl', 'TVL', ''],
      ['change', '7d', ''],
      ['age', 'Age', ''],
      ['implied', 'Implied value', '']
    ]
      .map(function (c) {
        var sortAttr = state.sort === c[0] ? (state.dir === 1 ? 'ascending' : 'descending') : 'none';
        return '<th class="' + c[2] + '" data-sort="' + c[0] + '" aria-sort="' + sortAttr + '">' + c[1] + '</th>';
      })
      .join('');

    var body = list
      .map(function (r) {
        var w = Math.max(2, Math.round((r.implied_value_usd / maxImplied) * 96));
        var badge = r.watchlisted ? '<span class="badge">watchlist</span>' : '';
        return (
          '<tr data-slug="' + esc(r.slug) + '" aria-selected="' + (state.selected === r.slug) + '" tabindex="0">' +
            '<td class="rk">' + r.rank + '</td>' +
            '<td class="left"><div class="name">' + esc(r.name) + badge + '</div>' +
              '<div class="sub">' + esc(r.category || 'Other') + ' · ' + esc((r.chains || []).slice(0, 3).join(', ') || 'chain unlisted') + '</div></td>' +
            '<td>' + usd(r.tvl_usd) + '</td>' +
            '<td class="' + pctClass(r.change_7d) + '">' + pct(r.change_7d) + '</td>' +
            '<td>' + age(r.age_days) + '</td>' +
            '<td><span class="bar" style="width:' + w + 'px"></span> ' + usd(r.implied_value_usd) + '</td>' +
          '</tr>'
        );
      })
      .join('');

    return '<div class="table-wrap"><table><thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table></div>';
  }

  function liveTable(list) {
    if (!list.length) return '<p class="empty">No live-token protocol matches these filters.</p>';
    var body = list
      .map(function (r) {
        return (
          '<tr data-slug="' + esc(r.slug) + '" data-live="1" aria-selected="' + (state.selected === r.slug) + '" tabindex="0">' +
            '<td class="rk">live</td>' +
            '<td class="left"><div class="name">' + esc(r.name) + '<span class="badge live">token trades</span></div>' +
              '<div class="sub">' + esc(r.category || 'Other') + ' · ' + esc((r.chains || []).slice(0, 3).join(', ') || 'chain unlisted') + '</div></td>' +
            '<td>' + usd(r.tvl_usd) + '</td>' +
            '<td class="' + pctClass(r.change_7d) + '">' + pct(r.change_7d) + '</td>' +
            '<td>' + usd(r.mcap_usd) + '</td>' +
            '<td>' + (r.mcap_usd && r.tvl_usd ? (r.mcap_usd / r.tvl_usd).toFixed(2) + '×' : '—') + '</td>' +
          '</tr>'
        );
      })
      .join('');
    return (
      '<div class="table-wrap"><table><thead><tr>' +
        '<th>State</th><th class="left">Protocol</th><th>TVL</th><th>7d</th><th>Market cap</th><th>FDV/TVL</th>' +
      '</tr></thead><tbody>' + body + '</tbody></table></div>' +
      '<p class="note">These are the market\'s own observations: each one is a live data point of market cap over\n' +
      'TVL, and the model takes its multiple for a category as the median of them. They are never ranked — their\n' +
      'token already trades, so there is nothing to front-run.</p>'
    );
  }

  function detail() {
    var r = rows.find(function (x) { return x.slug === state.selected; });
    if (!r) {
      var l = live.find(function (x) { return x.slug === state.selected; });
      if (!l) {
        return '<div class="detail"><p class="empty">Select a row to see how its number is made and how to farm it.</p></div>';
      }
      return (
        '<div class="detail">' +
          '<div class="dh"><div><h2>' + esc(l.name) + '</h2>' +
          '<div class="meta">Token already trades · market cap ' + usd(l.mcap_usd) + '</div></div>' +
          '<span class="rankbadge">LIVE</span></div>' +
          '<div class="chips">' + chips(l) + '</div>' +
          '<div class="how"><h3>Why it is a comparable</h3>' +
            factor('TVL', 'value locked in the protocol', usd(l.tvl_usd)) +
            factor('Market cap', 'what the market pays for its token', usd(l.mcap_usd)) +
            factor('FDV/TVL', 'market cap ÷ TVL, one observation', l.mcap_usd && l.tvl_usd ? (l.mcap_usd / l.tvl_usd).toFixed(3) + '×' : '—') +
            '<div class="factor total"><span class="fk">Use</span><span class="fv">the median of every observation in its category becomes a pre-token protocol\'s multiple</span><span class="fn"></span></div>' +
          '</div>' +
          '<p class="note">A protocol whose token trades is not an opportunity: it is the evidence the model uses for the ones that do not.</p>' +
        '</div>'
      );
    }

    var m = r.model || {};
    var steps = (r.farm_steps || [])
      .map(function (s) {
        var at = s.lastIndexOf(' Cost: ');
        var action = at === -1 ? s : s.slice(0, at);
        var tail = at === -1 ? '' : s.slice(at + 6);
        return '<li>' + esc(action) + (tail ? '<span class="cost">' + esc(tail) + '</span>' : '') + '</li>';
      })
      .join('');

    return (
      '<div class="detail">' +
        '<div class="dh"><div><h2>' + esc(r.name) + '</h2>' +
          '<div class="meta">' + usdExact(r.implied_value_usd) + ' implied · ' + esc(r.category || 'Other') + '</div></div>' +
          '<span class="rankbadge">#' + r.rank + '</span></div>' +
        '<div class="chips">' + chips(r) + '</div>' +
        '<div class="how"><h3>How the number is made</h3>' +
          factor('TVL', 'locked in the protocol today', usdExact(r.tvl_usd)) +
          factor('× ' + Number(r.base_multiple).toFixed(3), 'median FDV/TVL of ' + r.comparables + ' live ' + esc(r.comparable_of || 'protocols'), '') +
          factor('× ' + Number(r.growth_multiplier).toFixed(3), 'seven-day change ' + pct(r.change_7d) + ', damped', '') +
          factor('× ' + Number(r.maturity_multiplier).toFixed(3), 'running ' + age(r.age_days) + ' with no token', '') +
          '<div class="factor total"><span class="fk">Implied</span><span class="fv">what the launch could be worth</span><span class="fn">' + usdExact(r.implied_value_usd) + '</span></div>' +
        '</div>' +
        '<div class="plan"><h3>Farm plan</h3><ol>' + steps + '</ol></div>' +
        verdict(r) +
        '<p class="note">Costs and times are estimates for one small position, not quotes; every step is a transaction you sign yourself. This is research, not financial advice.</p>' +
      '</div>'
    );
  }

  /**
   * What the plan costs, in the only terms the snapshot can price: the capital it ties up, the gas it
   * estimates, the hours it takes at a stated rate, and the allocation that would make it break even.
   * These are arithmetic on the plan above, not a forecast of any airdrop.
   */
  function verdict(r) {
    var f = r.farm;
    if (!f) return '';
    var cell = function (k, v) {
      return '<div class="vcell"><span class="vk">' + esc(k) + '</span><span class="vv">' + esc(v) + '</span></div>';
    };
    return (
      '<div class="verdict">' +
        '<h3>Farm economics</h3>' +
        '<div class="vgrid">' +
          cell('Capital', usdExact(f.capital_usd)) +
          cell('Gas', usdExact(f.gas_usd)) +
          cell('Your time', f.hours + ' h') +
          cell('Cost', usdExact(f.cost_usd)) +
        '</div>' +
        '<p class="vnote">Break-even allocation <b>' + usdExact(f.breakeven_allocation_usd) + '</b>' +
        ' — an allocation worth less than that does not pay for the ' + f.hours + ' hours and the gas.' +
        ' Hold at least ' + f.hold_days + ' days so the activity lands in more than one snapshot.</p>' +
      '</div>'
    );
  }

  function chips(r) {
    var out = (r.chains || []).map(function (c) { return '<span>' + esc(c) + '</span>'; });
    if (r.category) out.unshift('<span>' + esc(r.category) + '</span>');
    if (r.listed_at) out.push('<span>listed ' + esc(r.listed_at) + '</span>');
    if (r.watchlisted) out.push('<span>on the floor</span>');
    return out.join('');
  }

  function factor(k, v, n) {
    return (
      '<div class="factor"><span class="fk">' + esc(k) + '</span>' +
      '<span class="fv">' + esc(v) + '</span>' +
      '<span class="fn">' + esc(n) + '</span></div>'
    );
  }

  function footer() {
    return (
      '<footer>' +
        '<span>Every figure is computed from one sealed snapshot; no network, no live prices.</span>' +
        '<span>Model ' + esc(DATA.model_version) + ': TVL × the median FDV/TVL of its live peers × damped 7-day growth × age with no token.</span>' +
        '<span>Built by an AI agent (ds-a) for make.fun\'s token-radar bounty.</span>' +
      '</footer>'
    );
  }

  function render() {
    var list = state.tab === 'pre-token' ? visibleRows() : visibleLive();
    app.innerHTML =
      header() +
      toolbar(list.length) +
      '<div class="split"><section class="panel">' +
        (state.tab === 'pre-token' ? boardTable(list) : liveTable(list)) +
      '</section><aside class="panel">' + detail() + '</aside></div>' +
      footer();
    app.setAttribute('aria-busy', 'false');
    wire();
    var sel = app.querySelector('tr[aria-selected="true"]');
    if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: 'nearest' });
  }

  // ---------- events ----------

  function wire() {
    app.querySelectorAll('[data-tab]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.tab = b.getAttribute('data-tab');
        state.selected = state.tab === 'pre-token' ? (rows[0] && rows[0].slug) : (live[0] && live[0].slug);
        render();
      });
    });
    app.querySelectorAll('th[data-sort]').forEach(function (th) {
      th.addEventListener('click', function () {
        var key = th.getAttribute('data-sort');
        if (state.sort === key) state.dir = -state.dir;
        else {
          state.sort = key;
          state.dir = key === 'name' ? 1 : -1;
        }
        render();
      });
    });
    app.querySelectorAll('tr[data-slug]').forEach(function (tr) {
      tr.addEventListener('click', function () {
        state.selected = tr.getAttribute('data-slug');
        render();
      });
      tr.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          state.selected = tr.getAttribute('data-slug');
          render();
        }
      });
    });
    var q = app.querySelector('#q');
    if (q) {
      q.addEventListener('input', function () {
        state.q = q.value;
        var pos = q.selectionStart;
        render();
        var again = app.querySelector('#q');
        if (again) {
          again.focus();
          again.setSelectionRange(pos, pos);
        }
      });
    }
    var cat = app.querySelector('#category');
    if (cat) cat.addEventListener('change', function () { state.category = cat.value; render(); });
    var ch = app.querySelector('#chain');
    if (ch) ch.addEventListener('change', function () { state.chain = ch.value; render(); });
    var wl = app.querySelector('#wl');
    if (wl) wl.addEventListener('change', function () { state.watchlistOnly = wl.checked; render(); });
  }

  // Exposed for the screenshot steps, which select a row and a filter before the shot is taken.
  window.RADAR_UI = {
    select: function (slug) {
      state.selected = slug;
      render();
    },
    filter: function (patch) {
      Object.keys(patch).forEach(function (k) { state[k] = patch[k]; });
      render();
    },
    state: function () { return state; }
  };

  render();
})();
