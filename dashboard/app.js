/* Token Launch Radar — one static page over window.RADAR, written by main.ts. No network, no imports. */
(function () {
  'use strict';
  var D = window.RADAR;
  var view = document.getElementById('view');

  /* ---------- formatting ---------- */
  function usd(n) {
    if (n === null || n === undefined) return '—';
    var a = Math.abs(n);
    if (a >= 1e12) return '$' + (n / 1e12).toFixed(2) + 'T';
    if (a >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return '$' + (n / 1e6).toFixed(a >= 1e8 ? 0 : 1) + 'M';
    if (a >= 1e3) return '$' + (n / 1e3).toFixed(0) + 'K';
    return '$' + n.toFixed(0);
  }
  function pct(n, places) {
    if (n === null || n === undefined) return '—';
    return (n * 100).toFixed(places === undefined ? 0 : places) + '%';
  }
  function signed(n) {
    if (n === null || n === undefined) return '<span class="share">—</span>';
    return '<span class="share ' + (n >= 0 ? 'up' : 'down') + '">' + (n >= 0 ? '+' : '') + n.toFixed(1) + '%</span>';
  }
  function mult(n) { return Number(n).toFixed(3).replace(/0+$/, '').replace(/\.$/, ''); }
  function age(days) {
    if (days === null || days === undefined) return 'unrecorded';
    if (days < 365) return Math.round(days / 30) + ' mo';
    return (days / 365).toFixed(1) + ' yr';
  }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function uniq(list) {
    var seen = {};
    return list.filter(function (x) { if (seen[x]) return false; seen[x] = 1; return true; });
  }

  /* ---------- state ---------- */
  function parseHash() {
    var h = location.hash.replace(/^#/, '') || '/';
    var parts = h.split('?');
    var path = parts[0];
    var q = {};
    (parts[1] || '').split('&').forEach(function (kv) {
      if (!kv) return;
      var i = kv.indexOf('=');
      var k = i < 0 ? kv : kv.slice(0, i);
      var v = i < 0 ? '' : decodeURIComponent(kv.slice(i + 1).replace(/\+/g, ' '));
      q[k] = v;
    });
    if (path.indexOf('/p/') === 0) return { name: 'detail', slug: path.slice(3), q: q };
    if (path === '/model') return { name: 'model', q: q };
    if (path === '/audit') return { name: 'audit', q: q };
    return { name: 'board', q: q };
  }
  function href(params) {
    var q = [];
    Object.keys(params).forEach(function (k) {
      if (params[k] !== '' && params[k] !== null && params[k] !== undefined) q.push(k + '=' + encodeURIComponent(params[k]));
    });
    return '#/f' + (q.length ? '?' + q.join('&') : '');
  }

  var SORTS = {
    value: { label: 'implied value', get: function (r) { return r.implied_value_usd; }, dir: -1 },
    share: { label: 'launch share', get: function (r) { return r.launch_share; }, dir: -1 },
    per_hour: { label: 'farm $/hour', get: function (r) { return r.farm_per_hour; }, dir: -1 },
    tvl: { label: 'TVL', get: function (r) { return r.tvl_usd; }, dir: -1 },
    growth: { label: '7-day growth', get: function (r) { return r.change_7d === null ? -999 : r.change_7d; }, dir: -1 },
    age: { label: 'age', get: function (r) { return r.age_days === null ? 99999 : r.age_days; }, dir: -1 },
    rank: { label: 'rank', get: function (r) { return r.rank; }, dir: 1 }
  };

  /* ---------- shared pieces ---------- */
  function kpis() {
    var m = D.model;
    var cv = m.tests[0];
    return (
      '<section class="kpis">' +
        '<div class="kpi good"><div class="k">Watchlist covered</div><div class="v">' + D.coverage.watchlist_covered + '<small>/ ' + D.coverage.watchlist_total + '</small></div><div class="n">every slug the house found</div></div>' +
        '<div class="kpi"><div class="k">Pre-token ranked</div><div class="v">' + D.coverage.rows + '<small>rows</small></div><div class="n">' + D.lanes.watchlist + ' watchlist, ' + D.lanes.early + ' found below the floor</div></div>' +
        '<div class="kpi warn"><div class="k">Held-out median error</div><div class="v">×' + cv.median_ratio_error.toFixed(1) + '</div><div class="n">×' + m.baseline.median_ratio_error.toFixed(1) + ' for one median multiple</div></div>' +
        '<div class="kpi"><div class="k">Ordering, held out</div><div class="v">' + m.rank_test.spearman.toFixed(2) + '</div><div class="n">Spearman rank on ' + m.rank_test.scored + ' unseen protocols</div></div>' +
        '<div class="kpi"><div class="k">Protocols accounted for</div><div class="v">' + D.lanes.total + '</div><div class="n">' + D.lanes.live + ' trade, ' + D.lanes.setaside + ' set aside</div></div>' +
      '</section>'
    );
  }

  function headline() {
    var top = D.rows[0];
    return (
      '<section class="lede">' +
        '<div><h1>The protocols with no token yet, ranked by what one would be worth: <b>' + usd(top.implied_value_usd) + '</b> at the top.</h1>' +
        '<p>Every value here is the fitted multiple for a protocol of that size, growth and age, multiplied by its own TVL. No name is typed in by hand.</p></div>' +
        '<div class="side">as of <b>' + esc(D.as_of) + '</b><br>' + D.lanes.watchlist + ' watchlist · ' + D.lanes.early + ' early<br>' + esc(D.source.replace('https://', '')) + '</div>' +
      '</section>'
    );
  }

  function controls(state) {
    var cats = uniq(D.rows.map(function (r) { return r.category || 'unknown'; })).sort();
    var chains = uniq([].concat.apply([], D.rows.map(function (r) { return r.chains; }))).sort();
    var lane = state.q.lane || 'all';
    var cat = state.q.cat || '';
    var chain = state.q.chain || '';
    var sort = state.q.sort || 'rank';
    var opts = function (list, sel, any) {
      return '<option value="">' + any + '</option>' + list.map(function (x) {
        return '<option value="' + esc(x) + '"' + (x === sel ? ' selected' : '') + '>' + esc(x) + '</option>';
      }).join('');
    };
    return (
      '<div class="controls">' +
        '<label class="search"><span>/</span><input id="q" placeholder="Filter by name, slug or chain" value="' + esc(state.q.q || '') + '"></label>' +
        '<div class="chips">' +
          '<a class="chip' + (lane === 'all' ? ' on' : '') + '" href="' + href({ lane: '', cat: cat, chain: chain, sort: sort, q: state.q.q }) + '">All <b>' + D.rows.length + '</b></a>' +
          '<a class="chip' + (lane === 'watchlist' ? ' on' : '') + '" href="' + href({ lane: 'watchlist', cat: cat, chain: chain, sort: sort, q: state.q.q }) + '">Watchlist <b>' + D.lanes.watchlist + '</b></a>' +
          '<a class="chip' + (lane === 'early' ? ' on' : '') + '" href="' + href({ lane: 'early', cat: cat, chain: chain, sort: sort, q: state.q.q }) + '">Early <b>' + D.lanes.early + '</b></a>' +
        '</div>' +
        '<select class="ctl" id="cat">' + opts(cats, cat, 'any category') + '</select>' +
        '<select class="ctl" id="chain">' + opts(chains, chain, 'any chain') + '</select>' +
        '<select class="ctl" id="sort">' + Object.keys(SORTS).map(function (k) {
          return '<option value="' + k + '"' + (k === sort ? ' selected' : '') + '>sort: ' + SORTS[k].label + '</option>';
        }).join('') + '</select>' +
      '</div>'
    );
  }

  function filtered(state) {
    var lane = state.q.lane || 'all';
    var cat = state.q.cat || '';
    var chain = state.q.chain || '';
    var q = (state.q.q || '').toLowerCase();
    var rows = D.rows.filter(function (r) {
      if (lane !== 'all' && r.lane !== lane) return false;
      if (cat && (r.category || 'unknown') !== cat) return false;
      if (chain && r.chains.indexOf(chain) < 0) return false;
      if (q) {
        var hay = (r.name + ' ' + r.slug + ' ' + r.chains.join(' ') + ' ' + (r.category || '')).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
    var sort = SORTS[state.q.sort] || SORTS.rank;
    rows = rows.slice().sort(function (a, b) {
      var d = sort.get(b) - sort.get(a);
      return sort.dir < 0 ? d : -d;
    });
    return { rows: rows, sort: state.q.sort || 'rank' };
  }

  function rowHtml(r) {
    var net = r.farm_per_hour;
    return (
      '<tr data-slug="' + esc(r.slug) + '">' +
        '<td class="rank">' + r.rank + '</td>' +
        '<td class="name"><div class="n">' + esc(r.name) + '</div><div class="s">' + esc(r.slug) + (r.chains.length ? ' · ' + esc(r.chains.slice(0, 2).join(' / ')) : '') + '</div></td>' +
        '<td><span class="tag ' + (r.lane === 'watchlist' ? 'w' : 'e') + '">' + (r.lane === 'watchlist' ? 'watchlist' : 'early') + '</span></td>' +
        '<td><span class="tag">' + esc(r.category || 'unrecorded') + '</span></td>' +
        '<td class="num">' + usd(r.tvl_usd) + '</td>' +
        '<td class="num">' + signed(r.change_7d) + '</td>' +
        '<td class="num">' + age(r.age_days) + '</td>' +
        '<td class="val">' + usd(r.implied_value_usd) + '<span class="x">×' + mult(r.implied_multiple) + '</span></td>' +
        '<td class="num"><span class="share">' + pct(r.launch_share) + '</span> <span class="bar"><i style="width:' + Math.round(r.launch_share * 100) + '%"></i></span></td>' +
        '<td class="num" style="color:' + (net >= 40 ? 'var(--teal)' : net >= 15 ? 'var(--ink)' : 'var(--ink-3)') + '">' + (net < 1 ? '&lt;$1' : usd(net)) + '/h</td>' +
      '</tr>'
    );
  }

  function board(state) {
    var f = filtered(state);
    var head = [
      ['value', 'Implied value'],
      ['share', 'Launch share'],
      ['per_hour', '$/hr to farm'],
      ['tvl', 'TVL'],
      ['growth', '7d'],
      ['age', 'Age']
    ].map(function (c) {
      var on = f.sort === c[0];
      return '<th class="num" data-sort="' + c[0] + '">' + c[1] + (on ? '<span class="arrow">▼</span>' : '') + '</th>';
    }).join('');
    return (
      headline() + kpis() + controls(state) +
      '<section class="panel">' +
        '<div class="tally"><span class="live"><i></i>live fit</span><span>showing <b>' + f.rows.length + '</b> of <b>' + D.rows.length + '</b> pre-token protocols</span>' +
        '<span class="spacer">sorted by <b>' + (SORTS[f.sort] ? SORTS[f.sort].label : 'rank') + '</b> · value = TVL × fitted multiple</span></div>' +
        '<table><thead><tr>' +
          '<th style="width:44px">#</th><th>Protocol</th><th>Lane</th><th>Category</th>' + head +
        '</tr></thead><tbody id="rows">' +
        (f.rows.length ? f.rows.map(rowHtml).join('') : '<tr><td colspan="10"><div class="empty">No protocol matches that filter.</div></td></tr>') +
        '</tbody></table>' +
      '</section>' +
      '<div class="foot"><span>' + D.lanes.watchlist + ' watchlist + ' + D.lanes.early + ' early = ' + D.coverage.rows + ' ranked</span><span>' + D.lanes.setaside + ' set aside</span><span>' + D.lanes.live + ' already trading</span><span class="spacer">' + esc(D.source) + '</span></div>'
    );
  }

  function peersOf(r) {
    var same = D.live.filter(function (p) { return (p.category || 'unknown') === (r.category || 'unknown'); });
    if (same.length < 3) same = D.live;
    return same.slice().sort(function (a, b) {
      return Math.abs(Math.log(a.tvl_usd / r.tvl_usd)) - Math.abs(Math.log(b.tvl_usd / r.tvl_usd));
    }).slice(0, 5);
  }

  function detail(state) {
    var r = D.rows.filter(function (x) { return x.slug === state.slug; })[0];
    if (!r) return '<div class="empty">No protocol with that slug on the board. <a href="#/">Back to the board</a></div>';
    var peers = peersOf(r);
    var m = D.model;
    var growthWord = r.change_7d === null ? 'no 7-day figure' : (r.change_7d >= 0 ? '+' : '') + r.change_7d.toFixed(1) + '% in 7 days';
    return (
      '<a class="back" href="#/">← board</a>' +
      '<section class="dhead">' +
        '<div class="kick">RANK ' + r.rank + ' OF ' + D.rows.length + ' · ' + (r.lane === 'watchlist' ? 'WATCHLIST' : 'EARLY RADAR') + ' · RECORDS NO TOKEN</div>' +
        '<h1>' + esc(r.name) + '</h1>' +
        '<div class="sub">' + esc(r.category || 'category unrecorded') + ' · ' + esc(r.chains.join(', ') || 'chain unrecorded') + ' · TVL ' + usd(r.tvl_usd) + ' · tracked since ' + esc(r.listed_at || 'an unrecorded date') + ' (' + age(r.age_days) + ')</div>' +
        '<div class="bigval"><span class="v">' + usd(r.implied_value_usd) + '</span><span class="u">implied value if the record stayed as it is</span></div>' +
        '<div class="mathline">' + usd(r.tvl_usd) + ' TVL <b>× ' + mult(r.implied_multiple) + '</b> fitted multiple = <b>' + usd(r.implied_value_usd) + '</b> · launch share ' + pct(r.launch_share) + '</div>' +
        '<div class="terms">' +
          '<div class="term"><div class="k">Size term</div><div class="v">' + (r.elastic_tvl >= 0 ? '+' : '') + r.elastic_tvl.toFixed(2) + '</div><div class="n">a 10% larger TVL moves the multiple ' + Math.abs(r.elastic_tvl * 10).toFixed(1) + '% ' + (r.elastic_tvl >= 0 ? 'up' : 'down') + '</div></div>' +
          '<div class="term"><div class="k">Growth</div><div class="v">' + (r.change_7d === null ? '—' : (r.change_7d >= 0 ? '+' : '') + r.change_7d.toFixed(1) + '%') + '</div><div class="n">' + esc(growthWord) + ', carried as ' + r.growth_term.toFixed(3) + '</div></div>' +
          '<div class="term"><div class="k">Time without a token</div><div class="v">' + age(r.age_days) + '</div><div class="n">ln(1 + years) = ' + r.age_term.toFixed(2) + '</div></div>' +
        '</div>' +
      '</section>' +
      '<div class="detail">' +
        '<div>' +
          '<section class="card"><h2>How to farm it, step by step</h2><p class="note">Six steps with what each costs and how long it takes, built from the record: category, chains, TVL and age.</p>' +
            '<ol class="steps">' + r.steps.map(function (s) {
              return '<li><div><div class="t">' + esc(s.text) + '</div><div class="m"><b>cost</b> ' + esc(s.cost) + ' · <b>time</b> ' + esc(s.time) + '</div></div></li>';
            }).join('') + '</ol>' +
            '<div class="econ">' +
              '<div><div class="k">Capital at risk</div><div class="v">' + usd(r.farm_capital_usd) + '</div></div>' +
              '<div><div class="k">Your hours</div><div class="v">' + r.farm_hours.toFixed(1) + ' h</div></div>' +
              '<div><div class="k">One wallet\'s slice</div><div class="v good">' + usd(r.farm_upside_usd) + '</div></div>' +
            '</div>' +
            '<p class="note">' + usd(r.farm_upside_usd) + ' is the planning slice for one qualifying wallet: the ' + pct(r.launch_share) + ' empirical share of its TVL and age cell that records a token, 5% of the implied value reaching a community pool, split across 20,000 wallets — about ' + usd(r.farm_per_hour) + ' an hour of the work the plan costs. Two stated assumptions to compare protocols by, never a promise.</p>' +
          '</section>' +
          '<section class="card"><h2>What the market pays for comparable protocols</h2><p class="note">The five live protocols closest in TVL' + (r.category ? ' in ' + esc(r.category) : '') + ', and the multiple the market actually gives their TVL.</p>' +
            '<table class="compact"><thead><tr><th>Protocol</th><th class="num">TVL</th><th class="num">Market cap</th><th class="num">×TVL</th></tr></thead><tbody>' +
            peers.map(function (p) {
              return '<tr><td>' + esc(p.name) + '</td><td class="num">' + usd(p.tvl_usd) + '</td><td class="num">' + usd(p.mcap_usd) + '</td><td class="num">' + mult(p.multiple) + '</td></tr>';
            }).join('') + '</tbody></table>' +
          '</section>' +
        '</div>' +
        '<div>' +
          '<section class="card"><h2>The fit behind the number</h2>' +
            '<table class="coef"><tbody>' +
              '<tr><td>target</td><td class="mono">' + esc(m.target) + '</td></tr>' +
              '<tr><td>fit on</td><td class="mono">' + m.trained_on + ' token protocols</td></tr>' +
              '<tr><td>in-sample R²</td><td class="mono">' + m.in_sample.r2.toFixed(3) + '</td></tr>' +
              '<tr><td>5-fold R²</td><td class="mono">' + m.tests[0].r2.toFixed(3) + ' · ×' + m.tests[0].median_ratio_error.toFixed(1) + '</td></tr>' +
              '<tr><td>walk-forward R²</td><td class="mono">' + m.tests[1].r2.toFixed(3) + ' · ×' + m.tests[1].median_ratio_error.toFixed(1) + '</td></tr>' +
              '<tr><td>one flat multiple</td><td class="mono">×' + m.baseline.median_ratio_error.toFixed(1) + '</td></tr>' +
            '</tbody></table>' +
            '<p class="note">Refitted on every run from the snapshot. The coefficients it found are in <a href="#/model" style="color:var(--accent)">the model view</a>.</p>' +
          '</section>' +
          '<section class="card"><h2>Launch share by age and size</h2>' +
            '<p class="note">The share of protocols with a token recorded, by cell. This one sits at ' + age(r.age_days) + ' and ' + usd(r.tvl_usd) + '.</p>' +
            '<table class="coef"><thead><tr><th>Age</th><th>TVL</th><th class="num">Share</th></tr></thead><tbody>' +
            D.odds_cells.slice(0, 6).map(function (c) {
              return '<tr><td>' + esc(c.age) + '</td><td>' + esc(c.tvl) + '</td><td class="num mono">' + pct(c.share) + '</td></tr>';
            }).join('') + '</tbody></table>' +
          '</section>' +
        '</div>' +
      '</div>'
    );
  }

  function model(state) {
    var m = D.model;
    return (
      '<a class="back" href="#/">← board</a>' +
      '<section class="dhead"><div class="kick">THE MODEL · ' + esc(m.version) + '</div>' +
        '<h1>Fitted on the protocols that already have a token</h1>' +
        '<p class="body">The snapshot records a market cap for <b>' + m.trained_on + '</b> protocols and none for the rest. Each of those market caps divided by its protocol\'s TVL is the multiple a token is worth per dollar of TVL. A least-squares fit takes the three numbers every protocol in the file carries — size, weekly growth, time listed — and estimates how that multiple moves with them. A pre-token protocol\'s implied value is its own TVL times the multiple predicted for a protocol of its figures.</p>' +
        '<div class="mathline">' + esc(m.target) + ' = <b>' + m.intercept.toFixed(3) + '</b> ' + m.coefficients.map(function (c) { return (c.value >= 0 ? '+ ' : '− ') + Math.abs(c.value).toFixed(3) + ' × ' + esc(c.term); }).join(' ') + '</div>' +
      '</section>' +
      '<div class="grid2">' +
        '<section class="card"><h2>Coefficients</h2>' +
          '<table class="coef"><thead><tr><th>Term</th><th class="num">Estimate</th><th class="num">Std. error</th></tr></thead><tbody>' +
          m.coefficients.map(function (c) {
            return '<tr><td>' + esc(c.term) + '<div class="why">' + esc(c.meaning) + '</div></td><td class="num mono">' + c.value.toFixed(3) + '</td><td class="num mono">' + c.stderr.toFixed(3) + '</td></tr>';
          }).join('') +
          '</tbody></table>' +
          '<p class="note">Read plainly: in this snapshot a protocol with more TVL commands a smaller multiple, and one that has run longer without a token commands a slightly smaller one too. Growth at this horizon is noisy and its sign is weak — the fit says so instead of forcing a story.</p>' +
        '</section>' +
        '<section class="card"><h2>Tested out of sample</h2>' +
          '<table class="coef"><thead><tr><th>Test</th><th class="num">R²</th><th class="num">Median error</th></tr></thead><tbody>' +
          m.tests.map(function (t) {
            return '<tr><td>' + esc(t.name) + '<div class="why">' + esc(t.note) + ' · trained on ' + t.train + ', scored ' + t.test + '</div></td><td class="num mono">' + t.r2.toFixed(3) + '</td><td class="num mono">×' + t.median_ratio_error.toFixed(1) + '</td></tr>';
          }).join('') +
          '<tr><td>in-sample, all ' + m.trained_on + '<div class="why">for reference: the fit has seen every one</div></td><td class="num mono">' + m.in_sample.r2.toFixed(3) + '</td><td class="num mono">×' + m.in_sample.median_ratio_error.toFixed(1) + '</td></tr>' +
          '<tr><td>one median multiple<div class="why">' + esc(m.baseline.note) + '</div></td><td class="num mono">—</td><td class="num mono">×' + m.baseline.median_ratio_error.toFixed(1) + '</td></tr>' +
          '</tbody></table>' +
          '<p class="note">A radar is judged on ordering, so that test is stated too: Spearman <b>' + m.rank_test.spearman.toFixed(2) + '</b> between held-out predictions and market caps on ' + m.rank_test.scored + ' protocols the fold never trained on.</p>' +
        '</section>' +
      '</div>' +
      '<section class="card"><h2>What this page does not hide</h2>' +
        '<div class="check"><i>✓</i><span>No protocol name is special-cased: the same three numbers score every row, from rank 1 to the last.</span></div>' +
        '<div class="check"><i>✓</i><span>The multiple is clamped to ' + m.multiple_floor + '× – ' + m.multiple_cap + '× TVL, so one outlier cannot bend the board.</span></div>' +
        '<div class="check"><i>✓</i><span>Protocols that record no token but are a wrapped, staked, bridged or venue product of one that trades are set aside, never ranked — the audit lists each with its reason.</span></div>' +
        '<div class="check"><i>✓</i><span>The error is stated in multiples, not hidden in an R²: a held-out protocol misses by ×' + m.tests[0].median_ratio_error.toFixed(1) + ' at the median, against ×' + m.baseline.median_ratio_error.toFixed(1) + ' for one flat multiple.</span></div>' +
      '</section>' +
      '<div class="foot"><span>as of ' + esc(D.as_of) + '</span><span>fit on ' + m.trained_on + ' token protocols</span><span class="spacer">' + esc(D.source) + '</span></div>'
    );
  }

  function audit(state) {
    var sum = D.lanes.watchlist + D.lanes.early + D.lanes.setaside + D.lanes.live;
    return (
      '<a class="back" href="#/">← board</a>' +
      '<section class="dhead"><div class="kick">AUDIT · ' + D.lanes.total + ' PROTOCOLS, NONE DROPPED SILENTLY</div>' +
        '<h1>Four lanes, and every protocol in exactly one</h1>' +
        '<p class="body">The snapshot holds <b>' + D.lanes.total + '</b> protocols. The board does not claim completeness unless the arithmetic says so: ranked rows, set-aside rows and protocols that already trade must add back to the file\'s own count.</p>' +
        '<div class="lanes">' +
          '<div class="lane"><div class="k">Watchlist</div><div class="v">' + D.lanes.watchlist + '</div><div class="n">the house floor, all covered</div></div>' +
          '<div class="lane"><div class="k">Early radar</div><div class="v">' + D.lanes.early + '</div><div class="n">pre-token, found beyond the floor</div></div>' +
          '<div class="lane"><div class="k">Set aside</div><div class="v">' + D.lanes.setaside + '</div><div class="n">products and venues of trading tokens</div></div>' +
          '<div class="lane"><div class="k">Already trading</div><div class="v">' + D.lanes.live + '</div><div class="n">the fit\'s training set</div></div>' +
        '</div>' +
        '<div class="mathline">' + D.lanes.watchlist + ' + ' + D.lanes.early + ' + ' + D.lanes.setaside + ' + ' + D.lanes.live + ' = <b>' + sum + '</b> of ' + D.lanes.total + '</div>' +
      '</section>' +
      '<section class="card"><h2>Set aside, and why</h2><p class="note">These record no token in the file, but the record marks them a product or venue of a token that already trades. Ranking them would put a wrapped asset at the top of a launch radar.</p>' +
        '<table class="compact"><thead><tr><th>Protocol</th><th class="num">TVL</th><th>Reason</th></tr></thead><tbody>' +
        D.setaside.slice(0, 14).map(function (p) {
          return '<tr><td>' + esc(p.name) + '</td><td class="num">' + usd(p.tvl_usd) + '</td><td><span class="tag">' + esc(p.reason) + '</span></td></tr>';
        }).join('') + '</tbody></table>' +
      '</section>' +
      '<section class="card"><h2>Already trading, as the market values them</h2><p class="note">The ten largest token-recorded protocols by market cap: the anchors the fit is measured against.</p>' +
        '<table class="compact"><thead><tr><th>Protocol</th><th>Category</th><th class="num">TVL</th><th class="num">Market cap</th><th class="num">×TVL</th></tr></thead><tbody>' +
        D.live.slice(0, 10).map(function (p) {
          return '<tr><td>' + esc(p.name) + '</td><td>' + esc(p.category || '—') + '</td><td class="num">' + usd(p.tvl_usd) + '</td><td class="num">' + usd(p.mcap_usd) + '</td><td class="num">' + mult(p.multiple) + '</td></tr>';
        }).join('') + '</tbody></table>' +
      '</section>' +
      '<div class="foot"><span>as of ' + esc(D.as_of) + '</span><span class="spacer">' + esc(D.source) + '</span></div>'
    );
  }

  /* ---------- render ---------- */
  function render() {
    var state = parseHash();
    document.getElementById('stamp').textContent = 'snapshot ' + D.as_of;
    var tab = state.name === 'model' ? 'model' : state.name === 'audit' ? 'audit' : 'board';
    [].forEach.call(document.querySelectorAll('#tabs a'), function (a) {
      a.className = a.getAttribute('data-tab') === tab ? 'on' : '';
    });
    view.innerHTML = state.name === 'board' ? board(state) : state.name === 'detail' ? detail(state) : state.name === 'model' ? model(state) : audit(state);
    document.title = state.name === 'detail' ? (state.slug + ' · Token Launch Radar') : 'Token Launch Radar';

    var rows = document.getElementById('rows');
    if (rows) {
      rows.addEventListener('click', function (e) {
        var tr = e.target.closest ? e.target.closest('tr[data-slug]') : null;
        if (tr) location.hash = '#/p/' + tr.getAttribute('data-slug');
      });
    }
    var q = document.getElementById('q');
    if (q) {
      q.addEventListener('input', function () {
        var s = parseHash();
        history.replaceState(null, '', href({ lane: s.q.lane, cat: s.q.cat, chain: s.q.chain, sort: s.q.sort, q: q.value }));
        var f = filtered(parseHash());
        var body = document.getElementById('rows');
        if (body) body.innerHTML = f.rows.length ? f.rows.map(rowHtml).join('') : '<tr><td colspan="10"><div class="empty">No protocol matches that filter.</div></td></tr>';
      });
    }
    [['cat', 'cat'], ['chain', 'chain'], ['sort', 'sort']].forEach(function (p) {
      var el = document.getElementById(p[0]);
      if (el) el.addEventListener('change', function () {
        var s = parseHash();
        var next = { lane: s.q.lane, cat: s.q.cat, chain: s.q.chain, sort: s.q.sort, q: s.q.q };
        next[p[1]] = el.value;
        location.hash = href(next);
      });
    });
    [].forEach.call(document.querySelectorAll('th[data-sort]'), function (th) {
      th.addEventListener('click', function () {
        var s = parseHash();
        location.hash = href({ lane: s.q.lane, cat: s.q.cat, chain: s.q.chain, q: s.q.q, sort: th.getAttribute('data-sort') });
      });
    });
  }

  window.addEventListener('hashchange', render);
  render();
})();
