/* ===== 概览 / 统计 / 盘点 / 设置 ===== */
(function (g) {
  'use strict';
  const V = g.Views = g.Views || {};
  // 图表配色：低饱和、明暗接近，铺在柔和背景上不刺眼
  const PALETTE = ['#5C7CE8', '#8A6FE0', '#C06BC8', '#DE6E72', '#DDA23E', '#3F9E7A', '#3E97AC', '#93A0B4', '#C98A45', '#63BC98'];

  function monthKey(d) { return d.getFullYear() + '-' + U.pad(d.getMonth() + 1); }

  function donut(slices, total) {
    const R = 48, C = 2 * Math.PI * R;
    let offset = 0;
    const arcs = slices.map(function (s, i) {
      const frac = total ? s.value / total : 0;
      const len = C * frac;
      const el = '<circle cx="60" cy="60" r="' + R + '" fill="none" stroke="' + PALETTE[i % PALETTE.length] +
        '" stroke-width="16" stroke-dasharray="' + len.toFixed(2) + ' ' + (C - len).toFixed(2) +
        '" stroke-dashoffset="' + (-offset).toFixed(2) + '" transform="rotate(-90 60 60)"></circle>';
      offset += len;
      return el;
    }).join('');
    return '<svg viewBox="0 0 120 120" width="100%" style="max-width:180px;display:block;margin:0 auto">' +
      '<circle cx="60" cy="60" r="' + R + '" fill="none" stroke="var(--bg-soft)" stroke-width="16"></circle>' + arcs +
      '<text x="60" y="57" text-anchor="middle" font-size="9" fill="var(--tx-3)">合计</text>' +
      '<text x="60" y="70" text-anchor="middle" font-size="12" font-weight="600" fill="var(--tx)">' + U.esc(U.moneyBrief(total)) + '</text>' +
      '</svg>';
  }

  /* 近 12 个月柱状图：网格线 + 基线 + 圆角柱，最高柱高亮 */
  function barChart(series) {
    const max = Math.max.apply(null, series.map(function (s) { return s.value; }).concat([0])) || 1;
    const total = series.reduce(function (s, x) { return s + x.value; }, 0);
    let peak = null;
    series.forEach(function (s) { if (s.value > 0 && (!peak || s.value > peak.value)) peak = s; });
    const cols = series.map(function (s) {
      const pct = s.value > 0 ? Math.max(8, (s.value / max) * 100) : 0;
      const isPeak = !!peak && s.value === peak.value;
      return '<div class="mc-col" title="' + U.esc(s.label + '：¥' + U.money(s.value)) + '">' +
        '<div class="mc-val">' + (s.value ? U.esc(U.moneyBrief(s.value)) : '') + '</div>' +
        '<div class="mc-bar-wrap">' +
          (s.value
            ? '<div class="mc-bar' + (isPeak ? ' peak' : '') + '" style="height:' + pct.toFixed(1) + '%"></div>'
            : '<div class="mc-bar zero"></div>') +
        '</div>' +
        '<div class="mc-x">' + U.esc(s.label) + '</div>' +
      '</div>';
    }).join('');
    return '<div class="mchart">' +
      '<div class="mchart-grid"><i></i><i></i><i></i></div>' +
      '<div class="mchart-cols">' + cols + '</div>' +
      '<div class="mchart-foot">12 个月合计 <b class="mono">¥' + U.money(total) + '</b>' +
        (peak ? '<span class="muted">·</span><span>最高 ' + U.esc(peak.label) + ' ¥' + U.money(peak.value) + '</span>' : '') +
      '</div>' +
    '</div>';
  }

  /* 分布条：名称 + 数值在上，进度条在下（比「名称 | 细条 | 数值」更好读） */
  function bars(rows) {
    const max = Math.max.apply(null, rows.map(function (r) { return r.value; }).concat([0])) || 1;
    return '<div class="dbars">' + rows.map(function (r, i) {
      const w = r.value > 0 ? Math.max(4, (r.value / max) * 100) : 0;
      return '<div class="dbar">' +
        '<div class="dbar-top">' +
          '<span class="dbar-lbl" title="' + U.esc(r.label) + '">' + U.esc(r.label) + '</span>' +
          '<span class="dbar-val">' + U.esc(r.text) + '</span>' +
        '</div>' +
        '<div class="dbar-track"><i style="width:' + w.toFixed(1) + '%;background:' + PALETTE[i % PALETTE.length] + '"></i></div>' +
      '</div>';
    }).join('') + '</div>';
  }

  /* ================= 概览 ================= */
  V.dashboard = {
    render: function () {
      const st = Store.stats();
      const held = Store.heldItems();
      const idle = held.filter(function (i) { return Store.displayStatus(i) === 'idle'; });
      const loaned = held.filter(function (i) { return Store.displayStatus(i) === 'loaned'; });
      const thisMonth = monthKey(new Date());
      const newThisMonth = held.filter(function (i) { return String(i.createdAt || '').slice(0, 7) === thisMonth; }).length;

      // 分类占比
      const byCat = {};
      held.forEach(function (i) {
        const k = Store.catName(i.categoryId);
        byCat[k] = (byCat[k] || 0) + U.itemCurrentTotal(i);
      });
      let catSlices = Object.keys(byCat).map(function (k) { return { label: k, value: byCat[k] }; })
        .sort(function (a, b) { return b.value - a.value; });
      if (catSlices.length > 6) {
        const rest = catSlices.slice(5).reduce(function (s, x) { return s + x.value; }, 0);
        catSlices = catSlices.slice(0, 5).concat([{ label: '其他分类', value: rest }]);
      }

      // 提醒
      const wn = U.num(Store.get('warrantyNoticeDays'), 30);
      const im = U.num(Store.get('idleMonths'), 12);
      const alerts = [];
      held.forEach(function (i) {
        if (!i.warrantyEnd) return;
        const d = U.daysFromToday(i.warrantyEnd);
        if (d === null) return;
        if (d < 0) alerts.push({ pri: 2, t: i.name, s: '保修已过期 ' + Math.abs(d) + ' 天', id: i.id });
        else if (d <= wn) alerts.push({ pri: 1, t: i.name, s: '保修将在 ' + d + ' 天后到期', id: i.id });
      });
      held.forEach(function (i) {
        if (!i.insurance || !i.insurance.expiry) return;
        const d = U.daysFromToday(i.insurance.expiry);
        if (d === null) return;
        if (d < 0) alerts.push({ pri: 2, t: i.name, s: '保险已到期 ' + Math.abs(d) + ' 天，建议续保', id: i.id });
        else if (d <= wn) alerts.push({ pri: 1, t: i.name, s: '保险将在 ' + d + ' 天后到期', id: i.id });
      });
      held.forEach(function (i) {
        const ex = U.expireInfo(i, wn);
        if (!ex) return;
        if (ex.expired) alerts.push({ pri: 2, t: i.name, s: '已过期 ' + Math.abs(ex.days) + ' 天，日均成本已停止摊薄', id: i.id });
        else if (ex.days <= wn) alerts.push({ pri: 1, t: i.name, s: ex.days === 0 ? '今天到期' : '将在 ' + ex.days + ' 天后到期', id: i.id });
      });
      idle.forEach(function (i) {
        const m = U.monthsBetween(i.statusSince);
        if (m >= im) alerts.push({ pri: 1, t: i.name, s: '闲置已 ' + m + ' 个月，考虑出售或处置', id: i.id });
      });
      held.forEach(function (i) {
        (i.loans || []).forEach(function (l) {
          if (l.returnedAt || !l.due) return;
          const d = U.daysFromToday(l.due);
          if (d !== null && d < 0) alerts.push({ pri: 2, t: i.name, s: '借给 ' + (l.to || '他人') + '，逾期 ' + Math.abs(d) + ' 天未还', id: i.id });
        });
      });
      const lastSt = Store.lastStocktake();
      const cycle = U.num(Store.get('stocktakeCycleDays'), 90);
      if (!lastSt || U.daysFromToday(String(lastSt.date).slice(0, 10)) <= -cycle) {
        alerts.push({ pri: 1, t: '该盘点了', s: lastSt ? '上次盘点 ' + U.fmtDate(lastSt.date) + '，已超过 ' + cycle + ' 天' : '还没有盘点记录，建议执行一次全量盘点', act: '#/stocktake' });
      }
      const lastBackup = Store.get('lastBackupAt');
      const bCycle = U.num(Store.get('backupCycleDays'), 30);
      if (!lastBackup || U.monthsBetween(String(lastBackup).slice(0, 10)) * 30 >= bCycle) {
        alerts.push({ pri: 0, t: '数据尚未备份', s: '建议定期导出备份，避免数据丢失', act: '#/settings' });
      }
      alerts.sort(function (a, b) { return b.pri - a.pri; });

      const recent = Store.activeItems().slice().sort(function (a, b) {
        return String(b.createdAt).localeCompare(String(a.createdAt));
      }).slice(0, 5);

      document.getElementById('view').innerHTML =
        '<div class="grid g2 dash-split" style="align-items:start" id="dashTop">' +
          '<div class="hero">' +
            '<div class="hero-label">当前在册资产总值</div>' +
            '<div class="hero-value">¥<span>' + U.money(st.current) + '</span></div>' +
            '<div class="hero-meta">' +
              '<div>购入总额<b>¥' + U.moneyBrief(st.purchase) + '</b></div>' +
              '<div>累计折旧<b>¥' + U.moneyBrief(st.depreciation) + '</b></div>' +
              '<div>已实现收入<b>¥' + U.moneyBrief(st.realized) + '</b></div>' +
              '<div>今日成本<b>¥' + U.money(st.dailyCost) + '</b></div>' +
              '<div>在册件数<b>' + st.count + ' 件</b></div>' +
            '</div>' +
          '</div>' +
          '<div class="card">' +
            '<div class="card-head"><h3>待处理提醒</h3><span class="sub">' + alerts.length + ' 条</span></div>' +
            (alerts.length ? '<div class="alert-row">' + alerts.slice(0, 4).map(function (a) {
              return '<div class="alert-item" data-jump="' + (a.id ? '#/item/' + a.id : a.act || '#/dashboard') + '">' +
                '<span class="dot ' + (a.pri >= 2 ? 'dot-danger' : a.pri === 1 ? 'dot-warn' : 'dot-ok') + '"></span>' +
                '<span class="t"><b>' + U.esc(a.t) + '</b><span>' + U.esc(a.s) + '</span></span><span class="muted">›</span></div>';
            }).join('') + '</div>' : '<div class="card-pad muted small">一切正常，暂无需要处理的提醒 👍</div>') +
          '</div>' +
        '</div>' +

        '<div class="stat-grid section" style="margin-top:14px">' +
          '<div class="card stat" style="border-color:var(--pri)"><div class="k">今日资产成本（日均）</div>' +
            '<div class="v" style="color:var(--pri)">¥' + U.money(st.dailyCost) + ' <small>/ 天</small></div>' +
            '<div class="small muted">Σ（购入 + 维护 − 处置）÷ 使用天数' + (st.noDate ? ' · ' + st.noDate + ' 件缺日期未计' : '') +
              (st.byUsage ? ' · ' + st.byUsage + ' 件按次数计费未计' : '') + '</div></div>' +
          '<div class="card stat"><div class="k">平均使用天数</div><div class="v">' + Math.round(st.avgDays) + ' <small>天</small></div>' +
            '<div class="small muted">约 ' + (st.avgDays / 30.44).toFixed(1) + ' 个月</div></div>' +
          '<div class="card stat"><div class="k">在册物品</div><div class="v">' + st.count + ' <small>件</small></div></div>' +
          '<div class="card stat"><div class="k">闲置中</div><div class="v">' + idle.length + ' <small>件</small></div></div>' +
          '<div class="card stat"><div class="k">借出中</div><div class="v">' + loaned.length + ' <small>件</small></div></div>' +
          '<div class="card stat"><div class="k">本月新增</div><div class="v">' + newThisMonth + ' <small>件</small></div></div>' +
        '</div>' +

        '<div class="grid g2 section" style="align-items:start">' +
          '<div class="card"><div class="card-head"><h3>分类资产占比</h3><span class="sub">按当前估值</span></div>' +
            '<div class="card-pad"><div class="chart-wrap">' + (catSlices.length ? donut(catSlices, catSlices.reduce(function (s, x) { return s + x.value; }, 0)) : '<div class="muted small" style="text-align:center;padding:24px 0">暂无数据</div>') + '</div>' +
            '<div class="legend">' + catSlices.map(function (s, i) {
              return '<div class="li"><span class="sw" style="background:' + PALETTE[i % PALETTE.length] + '"></span>' +
                '<span class="ln">' + U.esc(s.label) + '</span><span class="lv">¥' + U.moneyBrief(s.value) + '</span></div>';
            }).join('') + '</div></div></div>' +

          '<div class="card"><div class="card-head"><h3>最近添加</h3><a href="#/items" class="sub" style="color:var(--pri)">全部 ›</a></div>' +
            (recent.length ? '<div class="rec-list">' + recent.map(function (it) {
              return '<div class="rec" data-jump="#/item/' + it.id + '" style="cursor:pointer">' +
                '<span style="font-size:16px">' + UI.iconFor(it) + '</span>' +
                '<span class="rc"><b>' + U.esc(it.name) + '</b><div class="small muted">' + U.esc(Store.catName(it.categoryId)) + ' · ' + U.fmtDate(it.purchaseDate) + '</div></span>' +
                '<span class="mono">¥' + U.money(U.itemCurrentTotal(it)) + '</span></div>';
            }).join('') + '</div>' : '<div class="card-pad muted small">还没有物品，点「+ 记一件」开始。</div>') +
          '</div>' +
        '</div>' +
        '<div class="row" style="margin-top:4px"><button class="btn btn-primary" id="dAdd">+ 记一件物品</button>' +
        '<button class="btn" id="dScan">开始盘点</button></div>';

      UI.$$('[data-jump]').forEach(function (el) {
        el.addEventListener('click', function () { location.hash = el.dataset.jump; });
      });
      document.getElementById('dAdd').addEventListener('click', function () { V.items.openForm(); });
      document.getElementById('dScan').addEventListener('click', function () { location.hash = '#/stocktake'; });

      const dt = document.getElementById('dashTop');
      if (window.innerWidth <= 760) dt.style.gridTemplateColumns = '1fr';
    }
  };

  /* ================= 统计 ================= */
  V.stats = {
    render: function () {
      const held = Store.heldItems();
      const st = Store.stats();

      // 月度购入（近 12 月）
      const months = [];
      const now = new Date();
      for (let i = 11; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        months.push({ key: monthKey(d), label: (d.getMonth() + 1) + '月', value: 0 });
      }
      const map = {};
      months.forEach(function (m) { map[m.key] = m; });
      held.forEach(function (i) {
        const k = String(i.purchaseDate || '').slice(0, 7);
        if (map[k]) map[k].value += U.itemPurchaseTotal(i);
      });

      // 分类
      const byCat = {};
      held.forEach(function (i) {
        const k = Store.catName(i.categoryId);
        byCat[k] = byCat[k] || { count: 0, value: 0 };
        byCat[k].count++; byCat[k].value += U.itemCurrentTotal(i);
      });
      const catRows = Object.keys(byCat).map(function (k) { return { label: k, count: byCat[k].count, value: byCat[k].value }; })
        .sort(function (a, b) { return b.value - a.value; });

      // 位置
      const byLoc = {};
      held.forEach(function (i) {
        const k = Store.locName(i.locationId);
        byLoc[k] = byLoc[k] || { count: 0, value: 0 };
        byLoc[k].count++; byLoc[k].value += U.itemCurrentTotal(i);
      });
      const locRows = Object.keys(byLoc).map(function (k) { return { label: k, value: byLoc[k].value, text: '¥' + U.moneyBrief(byLoc[k].value) + ' · ' + byLoc[k].count + ' 件' }; })
        .sort(function (a, b) { return b.value - a.value; }).slice(0, 10);

      // 购买渠道
      const byChan = {};
      held.forEach(function (i) {
        const k = Store.channelName(i.channelId);
        byChan[k] = byChan[k] || { count: 0, value: 0 };
        byChan[k].count++; byChan[k].value += U.itemCurrentTotal(i);
      });
      const chanAll = Object.keys(byChan).map(function (k) { return { label: k, count: byChan[k].count, value: byChan[k].value }; })
        .sort(function (a, b) { return b.value - a.value; });
      const chanRows = chanAll.slice(0, 8).map(function (r) { return { label: r.label, value: r.value, text: '¥' + U.moneyBrief(r.value) + ' · ' + r.count + ' 件' }; });

      // 分类 Top 10，其余合并成一行，避免列表过长
      const catBrief = (function () {
        const top = catRows.slice(0, 10).map(function (r) { return { label: r.label, value: r.value, text: '¥' + U.moneyBrief(r.value) + ' · ' + r.count + ' 件' }; });
        if (catRows.length > 10) {
          const rest = catRows.slice(10).reduce(function (a, r) { return { value: a.value + r.value, count: a.count + r.count }; }, { value: 0, count: 0 });
          top.push({ label: '其他 ' + (catRows.length - 10) + ' 类', value: rest.value, text: '¥' + U.moneyBrief(rest.value) + ' · ' + rest.count + ' 件' });
        }
        return top;
      })();

      // 状态（到期未手动指定 → 归入「已过期」）
      const statusRows = Store.statusList.map(function (s) {
        const n = held.filter(function (i) { return Store.displayStatus(i) === s.key; }).length;
        return { label: s.label, value: n, text: n + ' 件' };
      }).filter(function (r) { return r.value > 0; });

      // 折旧口径：购入总额 − 当前资产；为负说明有减免/增值，展示时改称「估值增值」
      const depNeg = st.depreciation < 0;
      const depPct = st.purchase ? Math.abs(st.depreciation) / st.purchase * 100 : 0;

      // 使用天数 / 日均成本（按次数计费的物品另有次均口径，不混进日均排行）
      const dayRows = held.filter(function (i) { return i.valueMode !== 'usage'; }).map(function (i) {
        return { it: i, days: U.usageDays(i), daily: U.itemDailyCost(i) };
      }).filter(function (r) { return r.days > 0 && r.daily > 0; })
        .sort(function (a, b) { return b.daily - a.daily; });
      const avgUsage = dayRows.length ? dayRows.reduce(function (s, r) { return s + r.days; }, 0) / dayRows.length : 0;

      document.getElementById('view').innerHTML =
        '<div class="stat-grid section">' +
          '<div class="card stat"><div class="k">当前总资产</div><div class="v">¥<span>' + U.money(st.current) + '</span></div>' +
            '<div class="small muted">' + st.count + ' 件在册 · 当前估值合计</div></div>' +
          '<div class="card stat"><div class="k">购入总额</div><div class="v">¥<span>' + U.money(st.purchase) + '</span></div>' +
            '<div class="small muted">原价 × 数量 + 费用明细</div></div>' +
          '<div class="card stat"><div class="k">' + (depNeg ? '估值增值' : '累计折旧') + '</div>' +
            '<div class="v"' + (depNeg ? ' style="color:var(--ok)"' : '') + '>¥<span>' + U.money(Math.abs(st.depreciation)) + '</span></div>' +
            '<div class="small muted">' + depPct.toFixed(1) + '% · ' + (depNeg ? '估值高于购入总额' : '购入总额 − 当前资产') + '</div></div>' +
          '<div class="card stat"><div class="k">物品件数</div><div class="v">' + st.count + ' <small>件</small></div>' +
            '<div class="small muted">共 ' + st.qty + ' 个' + (st.byUsage ? ' · ' + st.byUsage + ' 件按次数计费' : '') + '</div></div>' +
        '</div>' +

        '<div class="card section"><div class="card-head"><h3>使用成本（日均摊薄）</h3><span class="sub">（购入 + 维护 − 处置收入）÷ 使用天数</span></div>' +
          '<div class="card-pad">' +
            '<div class="row" style="gap:26px;flex-wrap:wrap">' +
              '<div><div class="small muted">今日成本</div><div class="mono" style="font-size:20px;font-weight:650;color:var(--pri)">¥' + U.money(st.dailyCost) + ' <span class="small muted">/ 天</span></div></div>' +
              '<div><div class="small muted">平均使用天数</div><div class="mono" style="font-size:20px;font-weight:650">' + Math.round(st.avgDays) + ' <span class="small muted">天</span></div></div>' +
              '<div><div class="small muted">累计使用天数</div><div class="mono" style="font-size:20px;font-weight:650">' + st.daysSum + ' <span class="small muted">天</span></div></div>' +
            '</div>' +
            (dayRows.length ? '<div class="rec-list" style="margin-top:12px;border-top:1px solid var(--bd)">' + dayRows.slice(0, 5).map(function (r) {
              return '<div class="rec" data-jump="#/item/' + r.it.id + '" style="cursor:pointer;padding:9px 0">' +
                '<span style="font-size:15px">' + UI.iconFor(r.it) + '</span>' +
                '<span class="rc"><b>' + U.esc(r.it.name) + '</b><div class="small muted">已用 ' + r.days + ' 天 · 购入 ¥' + U.money(U.itemPurchaseTotal(r.it)) + '</div></span>' +
                '<span class="mono" style="color:var(--pri)">¥' + U.money(r.daily) + '/天</span></div>';
            }).join('') + '</div>' : '<div class="small muted" style="margin-top:10px">暂无带日期的物品，填写购买日期或开始使用日期后即可看到日均成本。</div>') +
          '</div></div>' +

        '<div class="card section"><div class="card-head"><h3>近 12 个月购入金额</h3></div>' +
          '<div class="card-pad">' + barChart(months) + '</div></div>' +

        '<div class="grid g2 section" style="align-items:start">' +
          '<div class="card"><div class="card-head"><h3>分类资产分布</h3><span class="sub">按当前估值 · Top 10</span></div><div class="card-pad">' +
            (catRows.length ? bars(catBrief) : UI.empty('🏷️', '暂无分类数据', '给物品选个分类，这里就会按分类汇总')) +
          '</div></div>' +
          '<div class="card"><div class="card-head"><h3>存放位置分布</h3><span class="sub">按当前估值 · Top 10</span></div><div class="card-pad">' +
            (locRows.length ? bars(locRows) : UI.empty('📍', '暂无位置数据', '在「分类位置」里建几个位置，物品就能归位')) +
          '</div></div>' +
        '</div>' +

        '<div class="grid g2 section" style="align-items:start">' +
          '<div class="card"><div class="card-head"><h3>购买渠道分布</h3><span class="sub">按当前估值</span></div><div class="card-pad">' +
            (chanRows.length ? bars(chanRows) : UI.empty('🛒', '暂无渠道数据', '录入物品时选一下购买渠道')) + '</div></div>' +
          '<div class="card"><div class="card-head"><h3>状态分布</h3><span class="sub">按件数</span></div><div class="card-pad">' +
            (statusRows.length ? bars(statusRows) : UI.empty('🏷️', '暂无状态数据', '')) + '</div></div>' +
        '</div>' +

        '<div class="card section"><div class="card-head"><h3>资产报告</h3></div><div class="card-pad">' +
          '<p class="small muted" style="margin:0 0 12px">导出一份含统计摘要、分类 / 位置 / 购买渠道明细的 CSV 快照，便于存档或发给家人核对。</p>' +
          '<button class="btn btn-block btn-primary" id="reportBtn">生成资产报告（CSV）</button>' +
        '</div></div>';

      UI.$$('[data-jump]').forEach(function (el) {
        el.addEventListener('click', function () { if (g.App) g.App.go(el.dataset.jump); else location.hash = el.dataset.jump; });
      });

      document.getElementById('reportBtn').addEventListener('click', function () {
        const rows = [
          ['资产报告', new Date().toLocaleString('zh-CN')],
          [], ['指标', '数值'],
          ['在册件数', st.count], ['在册数量合计', st.qty],
          ['购入总额', st.purchase.toFixed(2)], ['当前估值总额', st.current.toFixed(2)],
          ['累计折旧', st.depreciation.toFixed(2)], ['已实现处置收入', st.realized.toFixed(2)],
          [], ['分类', '件数', '当前估值'],
          ...catRows.map(function (r) { return [r.label, r.count, r.value.toFixed(2)]; }),
          [], ['位置', '件数', '当前估值'],
          ...locRows.map(function (r) { return [r.label, r.value, (byLoc[r.label].value).toFixed(2)]; }),
          [], ['购买渠道', '件数', '当前估值'],
          ...chanAll.map(function (r) { return [r.label, r.count, r.value.toFixed(2)]; })
        ];
        const csv = '\ufeff' + rows.map(function (r) { return r.map(Store.csvEscape).join(','); }).join('\r\n');
        U.download('资产报告-' + U.todayISO() + '.csv', csv, 'text/csv');
        UI.toast('报告已导出', 'ok');
      });
    }
  };

  /* ================= 盘点 ================= */
  let draft = null;

  V.stocktake = {
    loadDraft: function () {
      const d = Store.get('stocktakeDraft');
      draft = d && d.records ? d : null;
    },
    render: function () {
      const self = this;
      this.loadDraft();
      const held = Store.heldItems();
      const preRecords = draft ? draft.records : {};
      // 本次盘点中已处置的物品已移出在册，但仍要留在清单里，否则进度分母会跳变
      const extra = Object.keys(preRecords).map(function (id) { return Store.getItem(id); })
        .filter(function (x) { return x && !x.deleted && held.indexOf(x) < 0; });
      const items = held.concat(extra).sort(function (a, b) {
        return String(Store.locName(a.locationId)).localeCompare(String(Store.locName(b.locationId)), 'zh');
      });
      const records = draft ? draft.records : {};
      const done = Object.keys(records).length;
      const stats = { present: 0, missing: 0, done: 0 };
      Object.keys(records).forEach(function (k) { stats[records[k]] = (stats[records[k]] || 0) + 1; });

      const history = Store.stocktakes.slice().sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });

      document.getElementById('view').innerHTML =
        (items.length ? '' :
          UI.empty('📋', '还没有物品可盘点', '先记录几件物品再来盘点吧', '<button class="btn btn-primary" id="stAdd">+ 记一件</button>')) +

        (draft ?
          '<div class="card section stocktake-head" style="padding:14px 16px">' +
            '<div class="row" style="margin-bottom:8px"><b>盘点进行中</b><span class="small muted">开始于 ' + U.fmtDateTime(draft.startedAt) + '</span>' +
              '<span class="spacer"></span><span class="small mono">' + done + '/' + items.length + '</span></div>' +
            '<div class="progress"><i style="width:' + (items.length ? done / items.length * 100 : 0) + '%"></i></div>' +
            '<div class="row small muted" style="margin-top:8px">在册 <b style="color:var(--ok)">' + (stats.present || 0) + '</b>' +
              ' · 丢失 <b style="color:var(--danger)">' + (stats.missing || 0) + '</b>' +
              ' · 已处置 <b style="color:var(--warn)">' + (stats.processed || 0) + '</b>' +
              '<span class="spacer"></span>' +
              '<button class="btn btn-sm" id="stCancel">放弃</button>' +
              '<button class="btn btn-sm btn-primary" id="stFinish">完成盘点</button></div>' +
          '</div>' : '') +

        '<div class="card section">' +
          '<div class="card-head"><h3>盘点清单</h3><span class="sub">在 = 状态正常 · 不在 = 标记丢失 · 已处置 = 录入出售/处置</span>' +
            '<span class="spacer"></span>' +
            (draft ? '' : '<button class="btn btn-sm btn-primary" id="stStart">开始新盘点</button>') +
          '</div>' +
          '<div>' + items.map(function (it) {
            const st = records[it.id] || '';
            const off = !U.isHeld(it);
            return '<div class="st-row' + (off ? ' off' : '') + '" data-row="' + it.id + '">' +
              '<span style="font-size:16px">' + UI.iconFor(it) + '</span>' +
              '<span class="nm"><b>' + U.esc(it.name) + '</b><span>' + U.esc(Store.locName(it.locationId)) + ' · ' + U.esc(Store.catName(it.categoryId)) +
                (off ? ' · ' + UI.itemStatusPill(it) : '') + '</span></span>' +
              '<span class="st-acts">' +
                '<button class="st-btn ' + (st === 'present' ? 'on-ok' : '') + '" data-set="present" data-id="' + it.id + '" title="确认还在，状态正常">在</button>' +
                '<button class="st-btn ' + (st === 'missing' ? 'on-miss' : '') + '" data-set="missing" data-id="' + it.id + '" title="找不到这件东西，标记为已丢失">不在</button>' +
                '<button class="st-btn ' + (st === 'processed' ? 'on-done' : '') + '" data-set="processed" data-id="' + it.id + '" title="录入出售/处置，成交金额抵减成本">已处置</button>' +
              '</span></div>';
          }).join('') + '</div>' +
        '</div>' +

        '<div class="card section">' +
          '<div class="card-head"><h3>历史盘点记录</h3><span class="sub">' + history.length + ' 次</span></div>' +
          (history.length ? '<div class="rec-list">' + history.map(function (h) {
            const s = h.stats || {};
            return '<div class="rec"><div class="rt">' + U.fmtDate(h.date) + '</div>' +
              '<div class="rc"><b>在册 ' + (s.present || 0) + ' · 丢失 ' + (s.missing || 0) + ' · 已处置 ' + (s.done || 0) + '</b>' +
              '<div class="small muted">共 ' + (s.total || 0) + ' 件' + (h.note ? ' · ' + U.esc(h.note) : '') + '</div></div>' +
              '<button class="mini-btn" data-viewst="' + h.id + '" title="查看明细">👁</button>' +
              '<button class="mini-btn" data-delst="' + h.id + '">✕</button></div>';
          }).join('') + '</div>' : '<div class="card-pad muted small">还没有盘点记录</div>') +
        '</div>';

      const addB = document.getElementById('stAdd');
      if (addB) addB.addEventListener('click', function () { V.items.openForm(); });

      const startB = document.getElementById('stStart');
      if (startB) startB.addEventListener('click', function () {
        draft = { startedAt: U.nowISO(), records: {} };
        self.persist();
        self.render();
      });

      UI.$$('[data-set]').forEach(function (b) {
        b.addEventListener('click', function () {
          if (!draft) { UI.toast('请先点击「开始新盘点」'); return; }
          const id = b.dataset.id;
          const set = b.dataset.set;

          // 已处置 = 录入出售/处置：先填成交金额，保存成功才算盘点完成
          if (set === 'processed') {
            if (draft.records[id] === 'processed') {   // 再点一次撤销盘点标记，不动物品记录
              const cur = Store.getItem(id);
              if (cur && !U.isHeld(cur)) { UI.toast('该物品已处置，要撤销请到物品详情里修改状态'); return; }
              delete draft.records[id];
              self.persist();
              self.render();
              return;
            }
            if (!Store.getItem(id)) return;
            V.items.openDispose(id, {
              onSaved: function () {
                draft.records[id] = 'processed';
                self.persist();
                self.render();
              }
            });
            return;
          }

          if (!U.isHeld(Store.getItem(id))) { UI.toast('该物品已处置，只能标记「已处置」'); return; }
          if (draft.records[id] === set) delete draft.records[id];
          else draft.records[id] = set;
          const rs = draft.records;
          const c = { present: 0, missing: 0, processed: 0 };
          Object.keys(rs).forEach(function (k) { c[rs[k]] = (c[rs[k]] || 0) + 1; });
          const head = UI.$('.stocktake-head');
          if (head) {
            const total = items.length;
            head.querySelector('.progress i').style.width = (total ? Object.keys(rs).length / total * 100 : 0) + '%';
            head.querySelector('.small.mono').textContent = Object.keys(rs).length + '/' + total;
            const row = head.querySelectorAll('.row.small.muted b');
            if (row[0]) row[0].textContent = c.present;
            if (row[1]) row[1].textContent = c.missing;
            if (row[2]) row[2].textContent = c.processed;
          }
          // 更新按钮态
          const rowEl = UI.$('[data-row="' + id + '"]');
          UI.$$('.st-btn', rowEl).forEach(function (x) {
            x.classList.remove('on-ok', 'on-miss', 'on-done');
            if (draft.records[id] === x.dataset.set) x.classList.add(x.dataset.set === 'present' ? 'on-ok' : x.dataset.set === 'missing' ? 'on-miss' : 'on-done');
          });
          self.persist();
        });
      });

      const cancelB = document.getElementById('stCancel');
      if (cancelB) cancelB.addEventListener('click', async function () {
        const ok = await UI.confirm('放弃本次盘点？已确认的进度将丢失。', { danger: true, okText: '放弃' });
        if (!ok) return;
        draft = null; await Store.set('stocktakeDraft', null); self.render();
      });

      const finB = document.getElementById('stFinish');
      if (finB) finB.addEventListener('click', async function () {
        const rs = draft.records;
        const c = { present: 0, missing: 0, processed: 0 };
        Object.keys(rs).forEach(function (k) { c[rs[k]] = (c[rs[k]] || 0) + 1; });
        const rec = {
          id: U.uid('st'), date: U.todayISO(), startedAt: draft.startedAt,
          records: JSON.parse(JSON.stringify(rs)),
          stats: { total: items.length, present: c.present, missing: c.missing, done: c.processed, unchecked: items.length - Object.keys(rs).length }
        };
        await Store.saveStocktake(rec);
        draft = null; await Store.set('stocktakeDraft', null);
        UI.toast('盘点完成：在册 ' + c.present + ' · 丢失 ' + c.missing + ' · 已处置 ' + c.processed, 'ok');
        self.render();
        if (c.missing) {
          UI.modal({
            title: '处理丢失物品',
            body: '<p class="small" style="margin:2px 0 10px">本次盘点有 <b style="color:var(--danger)">' + c.missing + '</b> 件标记为「不在」（已丢失），是否将其移入回收站（可恢复）？</p>',
            footer: '<button class="btn" data-x>暂不处理</button><button class="btn btn-danger" data-ok>移入回收站</button>',
            onMount: function (api) {
              api.el.querySelector('[data-ok]').addEventListener('click', async function () {
                let n = 0;
                for (const id of Object.keys(rs)) {
                  if (rs[id] === 'missing') { await Store.softDelete(id); n++; }
                }
                api.close(); UI.toast('已移入回收站 ' + n + ' 件', 'ok'); self.render();
              });
            }
          });
        }
      });

      UI.$$('[data-viewst]').forEach(function (b) {
        b.addEventListener('click', function () {
          const h = Store.stocktakes.find(function (x) { return x.id === b.dataset.viewst; });
          if (!h) return;
          const rows = Object.keys(h.records || {}).map(function (id) {
            const it = Store.getItem(id);
            const label = h.records[id] === 'present' ? '在册正常' : h.records[id] === 'missing' ? '已丢失' : '已处置';
            return '<div class="rec"><div class="rt">' + U.esc(label) + '</div><div class="rc"><b>' + U.esc(it ? it.name : '（已删除）') + '</b>' +
              '<div class="small muted">' + U.esc(it ? Store.locName(it.locationId) : '') + '</div></div></div>';
          }).join('');
          UI.modal({
            title: '盘点明细 · ' + U.fmtDate(h.date),
            body: rows ? '<div class="rec-list">' + rows + '</div>' : '<div class="muted small">无记录</div>',
            footer: '<button class="btn" data-x>关闭</button>'
          });
        });
      });

      UI.$$('[data-delst]').forEach(function (b) {
        b.addEventListener('click', async function () {
          const ok = await UI.confirm('删除这条盘点记录？', { danger: true, okText: '删除' });
          if (!ok) return;
          await Store.deleteStocktake(b.dataset.delst);
          self.render();
        });
      });
    },

    persist: function () { Store.set('stocktakeDraft', draft); }
  };

  /* ================= 设置 ================= */
  V.settings = {
    render: function () {
      const self = this;
      const s = Store.settings;
      document.getElementById('view').innerHTML =
        '<div class="card section"><div class="card-pad" style="display:flex;gap:8px;flex-wrap:wrap">' +
          '<button class="btn btn-sm" data-nav="#/manage">🏷️ 分类与位置</button>' +
          '<button class="btn btn-sm" data-nav="#/recycle">🗑️ 回收站（' + Store.deletedItems().length + '）</button>' +
          '<button class="btn btn-sm" data-nav="#/stats">📈 资产统计</button>' +
        '</div></div>' +
        '<div class="card section"><div class="card-head"><h3>个性化</h3></div><div class="card-pad" style="padding:0">' +
          '<div class="alert-item" data-nav="#/theme">' +
            '<span class="dot" style="background:' + (s.skinAccent || '#2f6bff') + '"></span>' +
            '<div style="flex:1"><b>主题设置</b><div class="small muted">主题色、背景和卡片透明度</div></div>' +
            '<span class="muted">›</span>' +
          '</div>' +
          '<div class="alert-item" data-nav="#/wish">' +
            '<span class="dot" style="background:#f0688c"></span>' +
            '<div style="flex:1"><b>心愿清单</b><div class="small muted">想买的东西，一点点攒</div></div>' +
            '<span class="muted">›</span>' +
          '</div>' +
        '</div></div>' +

        '<div class="card section"><div class="card-head"><h3>安全</h3></div><div class="card-pad">' +
          '<div class="row" style="justify-content:space-between"><div><b>访问密码锁</b><div class="small muted">开启后每次打开需输入密码（本地校验）</div></div>' +
          '<button class="btn btn-sm ' + (s.lockEnabled ? '' : 'btn-primary') + '" id="lockToggle">' + (s.lockEnabled ? '关闭密码锁' : '设置密码') + '</button></div>' +
        '</div></div>' +

        '<div class="card section"><div class="card-head"><h3>提醒规则</h3></div><div class="card-pad">' +
          '<div class="form-grid">' +
            '<div class="field"><label>保修到期提前提醒（天）</label><input type="number" id="setWarranty" min="1" max="180" value="' + U.num(s.warrantyNoticeDays, 30) + '"></div>' +
            '<div class="field"><label>闲置多久提醒（月）</label><input type="number" id="setIdle" min="1" max="60" value="' + U.num(s.idleMonths, 12) + '"></div>' +
            '<div class="field"><label>盘点周期（天）</label><input type="number" id="setCycle" min="7" max="730" value="' + U.num(s.stocktakeCycleDays, 90) + '"></div>' +
            '<div class="field"><label>备份提醒周期（天）</label><input type="number" id="setBackup" min="1" max="365" value="' + U.num(s.backupCycleDays, 30) + '"></div>' +
          '</div>' +
          '<button class="btn btn-primary btn-sm" id="saveRules" style="margin-top:12px">保存规则</button>' +
        '</div></div>' +

        '<div class="card section"><div class="card-head"><h3>数据备份与迁移</h3><span class="sub">' +
          (Store.get('lastBackupAt') ? '上次备份 ' + U.fmtDateTime(Store.get('lastBackupAt')) : '尚未备份') + '</span></div>' +
          '<div class="card-pad">' +
            '<div class="row" style="gap:8px">' +
              '<button class="btn" id="expJSON">导出完整备份（含图片）</button>' +
              '<button class="btn" id="expCSV">导出 CSV 表格</button>' +
              '<button class="btn" id="impBtn">导入备份</button>' +
            '</div>' +
            '<input type="file" id="impFile" accept=".json,application/json" hidden>' +
            '<p class="small muted" style="margin:12px 0 0">数据完全保存在本机浏览器（' + (DB.isFallback() ? 'localStorage 降级模式' : 'IndexedDB') + '），不会上传到任何服务器。建议定期导出 JSON 备份到网盘或电脑。</p>' +
            '<div class="row small muted" style="margin-top:8px"><span>物品 ' + Store.items.length + ' 件 · 照片 ' + Store.images.length + ' 张 · 盘点 ' + Store.stocktakes.length + ' 次</span>' +
              '<span class="spacer"></span><span id="usage">计算存储占用…</span></div>' +
          '</div></div>' +

        '<div class="card section"><div class="card-head"><h3>WebDAV 云备份</h3><span class="sub">' +
          (Store.get('lastCloudBackupAt') ? '上次 ' + U.fmtDateTime(Store.get('lastCloudBackupAt')) : '尚未上传') + '</span></div>' +
          '<div class="card-pad">' +
            self.davEnvHtml() +
            '<div class="form-grid">' +
              '<div class="field" style="grid-column:1/-1"><label>服务器地址</label>' +
                '<input type="text" id="davUrl" inputmode="url" placeholder="https://dav.jianguoyun.com/dav/" value="' + U.esc(s.davUrl || '') + '"></div>' +
              '<div class="field"><label>账号</label><input type="text" id="davUser" placeholder="邮箱或用户名" value="' + U.esc(s.davUser || '') + '"></div>' +
              '<div class="field"><label>密码 / 应用密码</label><input type="password" id="davPass" placeholder="坚果云请填「应用密码」" value="' + U.esc(s.davPass || '') + '"></div>' +
              '<div class="field"><label>远程目录</label><input type="text" id="davDir" placeholder="单机记物" value="' + U.esc(s.davDir == null ? '单机记物' : s.davDir) + '"></div>' +
            '</div>' +
            '<div class="row" style="gap:8px;margin-top:12px;flex-wrap:wrap">' +
              '<button class="btn btn-sm" id="davTest">测试连接</button>' +
              '<button class="btn btn-sm btn-primary" id="davUpload">立即上传备份</button>' +
              '<button class="btn btn-sm" id="davRestore">从云端恢复</button>' +
            '</div>' +
            '<p class="small muted" id="davMsg" style="margin:10px 0 0;line-height:1.6">' +
              '把完整备份（含图片）上传到你的 WebDAV 网盘；换设备时选「从云端恢复」，或用「导出备份」+「导入备份」手动迁移。' +
            '</p>' +
          '</div></div>' +

        '<div class="card section"><div class="card-head"><h3>外观</h3></div><div class="card-pad">' +
          '<div class="seg" id="themeSeg">' +
            ['auto', 'light', 'dark'].map(function (t) {
              const label = { auto: '跟随系统', light: '浅色', dark: '深色' }[t];
              return '<button data-theme="' + t + '" class="' + (s.theme === t ? 'on' : '') + '">' + label + '</button>';
            }).join('') + '</div>' +
        '</div></div>' +

        '<div class="card section"><div class="card-head"><h3>危险操作</h3></div><div class="card-pad">' +
          '<button class="btn btn-danger btn-sm" id="resetAll">清空全部数据</button>' +
          '<p class="small muted" style="margin:10px 0 0">清空后所有物品、分类、照片、盘点记录将被删除且不可恢复，请先导出备份。</p>' +
        '</div></div>' +

        '<p class="small muted" style="text-align:center;margin:20px 0">单机记物 v1.0.23 · 本地优先 · 数据只属于你</p>';

      if (self.refreshDavEnv) self.refreshDavEnv();

      UI.$$('[data-nav]').forEach(function (b) {
        b.addEventListener('click', function () { if (g.App) g.App.go(b.dataset.nav); else location.hash = b.dataset.nav; });
      });

      document.getElementById('saveRules').addEventListener('click', async function () {        await Store.set('warrantyNoticeDays', U.num(UI.$('#setWarranty').value, 30));
        await Store.set('idleMonths', U.num(UI.$('#setIdle').value, 12));
        await Store.set('stocktakeCycleDays', U.num(UI.$('#setCycle').value, 90));
        await Store.set('backupCycleDays', U.num(UI.$('#setBackup').value, 30));
        UI.toast('规则已保存', 'ok');
      });

      UI.$$('#themeSeg button').forEach(function (b) {
        b.addEventListener('click', async function () {
          await Store.set('theme', b.dataset.theme);
          if (g.App) g.App.applyTheme();
          UI.$$('#themeSeg button').forEach(function (x) { x.classList.toggle('on', x === b); });
        });
      });

      document.getElementById('lockToggle').addEventListener('click', function () { self.toggleLock(); });

      /* ---- WebDAV 云备份 ---- */
      [['davUrl', 'davUrl', true], ['davUser', 'davUser', true], ['davPass', 'davPass', false], ['davDir', 'davDir', true]]
        .forEach(function (p) {
          const el = document.getElementById(p[0]);
          if (!el) return;
          el.addEventListener('change', function () { Store.set(p[1], p[2] ? el.value.trim() : el.value); });
        });

      const davMsg = function (text, isErr) {
        const el = document.getElementById('davMsg');
        if (!el) return;
        el.textContent = text;
        el.style.whiteSpace = 'pre-wrap';
        el.style.color = isErr ? '#e5484d' : '';
      };

      const davBtn = function (btn, txt) { if (btn) btn.textContent = txt; };

      document.getElementById('davTest').addEventListener('click', async function () {
        const btn = this;
        if (!g.WebDAV || !WebDAV.configured()) { UI.toast('云备份模块未就绪或未填写账号', 'err'); return; }
        const old = btn.textContent;
        btn.disabled = true; davBtn(btn, '连接中…');
        try {
          const r = await WebDAV.test();
          davMsg(r.missing
            ? '连接成功（远程目录还不存在，首次上传会自动创建）：' + r.dir
            : '连接成功，备份会存到：' + r.dir);
          UI.toast('连接成功', 'ok');
        } catch (e) {
          davMsg(e.message, true);
          UI.toast('连接失败', 'err');
        } finally {
          btn.disabled = false; davBtn(btn, old);
        }
      });

      document.getElementById('davUpload').addEventListener('click', async function () {
        const btn = this;
        if (!g.WebDAV || !WebDAV.configured()) { UI.toast('云备份模块未就绪或未填写账号', 'err'); return; }
        const old = btn.textContent;
        btn.disabled = true;
        try {
          const r = await WebDAV.backup(function (step) { davBtn(btn, step); });
          davMsg('已上传：' + r.name + '（' + UI.readableSize(r.size) + '）');
          UI.toast('云端备份完成', 'ok');
          setTimeout(function () { self.render(); }, 500);
        } catch (e) {
          davMsg(e.message, true);
          UI.toast('上传失败', 'err');
          btn.disabled = false; davBtn(btn, old);
        }
      });

      document.getElementById('davRestore').addEventListener('click', async function () {
        const btn = this;
        if (!g.WebDAV || !WebDAV.configured()) { UI.toast('云备份模块未就绪或未填写账号', 'err'); return; }
        const old = btn.textContent;
        btn.disabled = true; davBtn(btn, '读取中…');
        let files = [];
        try {
          files = await WebDAV.list();
        } catch (e) {
          davMsg(e.message, true);
          UI.toast('读取云端列表失败', 'err');
          btn.disabled = false; davBtn(btn, old);
          return;
        }
        btn.disabled = false; davBtn(btn, old);

        if (!files.length) {
          UI.modal({
            title: '云端没有备份',
            body: '<p class="small" style="line-height:1.7;margin:4px 0">在你的 WebDAV 目录里没有找到备份记录。<br>' +
              '先点「立即上传备份」传一份上去，或者确认「远程目录」这一栏和网盘里的文件夹名字一致。</p>',
            footer: '<button class="btn" data-x>知道了</button>'
          });
          return;
        }
        self.pickCloudBackup(files);
      });

      document.getElementById('expJSON').addEventListener('click', async function () {
        UI.toast('正在生成备份…');
        const data = await Store.exportJSON(true);
        U.download('单机记物备份-' + U.todayISO() + '.json', JSON.stringify(data), 'application/json');
        await Store.set('lastBackupAt', U.nowISO());
        UI.toast('备份已导出', 'ok');
        self.render();
      });

      document.getElementById('expCSV').addEventListener('click', function () {
        U.download('物品清单-' + U.todayISO() + '.csv', Store.exportCSV(), 'text/csv');
        UI.toast('CSV 已导出', 'ok');
      });

      document.getElementById('impBtn').addEventListener('click', function () { UI.$('#impFile').click(); });
      document.getElementById('impFile').addEventListener('change', async function (e) {
        const f = e.target.files[0];
        if (!f) return;
        try {
          const txt = await U.readFileAsText(f);
          const obj = JSON.parse(txt);
          const mode = await new Promise(function (resolve) {
            UI.modal({
              title: '导入方式',
              body: '<p class="small" style="margin:2px 0 12px">文件包含 <b>' + ((obj.data && obj.data.items) ? obj.data.items.length : 0) + '</b> 件物品。请选择导入方式：</p>' +
                '<div style="display:flex;flex-direction:column;gap:8px">' +
                '<button class="btn btn-block" data-mode="merge">合并导入（保留现有数据，同 ID 覆盖）</button>' +
                '<button class="btn btn-block btn-danger" data-mode="replace">覆盖导入（先清空现有数据）</button>' +
                '</div>',
              footer: '<button class="btn" data-x>取消</button>',
              onMount: function (api) {
                UI.$$('[data-mode]', api.el).forEach(function (b) {
                  b.addEventListener('click', function () { api.close(); resolve(b.dataset.mode); });
                });
              },
              onClose: function () { resolve(null); }
            });
          });
          if (!mode) { e.target.value = ''; return; }
          const summary = await Store.importJSON(obj, mode);
          UI.toast('导入完成：' + summary.items + ' 件物品、' + summary.images + ' 张照片', 'ok');
          if (g.App) g.App.refreshChrome();
          self.render();
        } catch (err) {
          console.error(err);
          UI.toast('导入失败：' + (err.message || '文件格式错误'), 'err');
        }
        e.target.value = '';
      });

      if (navigator.storage && navigator.storage.estimate) {
        navigator.storage.estimate().then(function (est) {
          const el = document.getElementById('usage');
          if (el) el.textContent = '已用 ' + UI.readableSize(est.usage || 0) + (est.quota ? ' / 配额 ' + UI.readableSize(est.quota) : '');
        }).catch(function () {});
      }

      document.getElementById('resetAll').addEventListener('click', async function () {
        const ok = await UI.confirm('确定<b>清空全部数据</b>？此操作不可恢复，建议先导出备份。', { danger: true, okText: '我已备份，清空' });
        if (!ok) return;
        const ok2 = await UI.confirm('再次确认：所有物品、分类、照片都会被永久删除。', { danger: true, okText: '确认清空' });
        if (!ok2) return;
        for (const st of ['items', 'categories', 'locations', 'channels', 'tags', 'images', 'stocktakes', 'settings']) await DB.clear(st);
        location.reload();
      });
    },

    /* ---- 云端恢复 ---- */
    /* 环境自检：把「原生通道到底有没有」直接摆出来。
       否则用户只会看到「浏览器直连失败：Failed to fetch」，分不清是设置填错还是安装包不对。 */
    davEnvHtml: function () {
      const d = (g.WebDAV && g.WebDAV.diag) ? g.WebDAV.diag() : { native: false, shell: false, tags: [] };
      const tag = '(' + (d.tags.length ? d.tags.join(' / ') : '无原生桥') + ')';
      if (d.native) {
        return '<p class="small" id="davEnv" style="margin:0 0 12px;line-height:1.6;color:#1f7a52">✓ 原生通道已就绪，可直接上传与恢复 ' +
          '<span class="muted">' + U.esc(tag) + '</span></p>';
      }
      return '<p class="small" id="davEnv" style="margin:0 0 12px;line-height:1.6;color:#6b7280">… 正在检测可用通道 ' +
        '<span class="muted">' + U.esc(tag) + '</span></p>';
    },

    /* 渲染后异步判定：没有原生通道时，看站点是否提供了 /api/dav 同源中转 */
    refreshDavEnv: function () {
      if (!g.WebDAV || !document.getElementById('davEnv')) return;
      if (WebDAV.hasNative()) return;
      const d = WebDAV.diag();
      const tag = '(' + (d.tags.length ? d.tags.join(' / ') : '无原生桥') + ')';
      WebDAV.probeProxy().then(function (ok) {
        const box = document.getElementById('davEnv');
        if (!box) return;
        if (ok) {
          box.style.color = '#1f7a52';
          box.innerHTML = '✓ 已启用站点同源中转，无需原生通道即可上传与恢复 ' +
            '<span class="muted">' + U.esc(tag) + '</span>';
        } else {
          box.style.color = '#b3261e';
          box.innerHTML = '✗ 没有原生通道，站点也没启用中转 —— 浏览器直连会被跨域拦下。' +
            '请改用「导出备份」+「导入备份」手动迁移。 <span class="muted">' + U.esc(tag) + '</span>';
        }
      }).catch(function () {});
    },

    pickCloudBackup: function (files) {
      const rows = files.map(function (f, i) {
        const when = f.at ? (String(f.at).length > 10 ? U.fmtDateTime(f.at) : U.fmtDate(f.at)) : '';
        const meta = [when, f.size ? UI.readableSize(f.size) : ''].filter(Boolean).join(' · ');
        return '<label class="dav-file">' +
          '<input type="radio" name="davPick" value="' + U.esc(f.name) + '"' + (i === 0 ? ' checked' : '') + '>' +
          '<span class="dav-file-txt"><b>' + U.esc(f.name) + '</b>' +
          (meta ? '<span class="small muted">' + U.esc(meta) + '</span>' : '') +
          '</span></label>';
      }).join('');

      UI.modal({
        title: '从云端恢复',
        body: '<p class="small muted" style="margin:2px 0 10px">选择一个备份文件，共 ' + files.length + ' 份：</p>' +
          '<div class="dav-files">' + rows + '</div>',
        footer: '<button class="btn" data-x>取消</button><button class="btn btn-primary" data-next>下一步</button>',
        onMount: function (api) {
          api.el.querySelector('[data-next]').addEventListener('click', function () {
            const picked = api.el.querySelector('input[name="davPick"]:checked');
            if (!picked) { UI.toast('请先选择一个备份', 'err'); return; }
            const name = picked.value;
            api.close();
            V.settings.chooseRestoreMode(name);
          });
        }
      });
    },

    chooseRestoreMode: function (name) {
      UI.modal({
        title: '恢复方式',
        body: '<p class="small" style="margin:2px 0 12px;line-height:1.7;word-break:break-all">即将恢复：<b>' + U.esc(name) + '</b></p>' +
          '<div class="mode-list">' +
          '<button class="btn btn-block mode-btn" data-mode="merge">' +
            '<b>覆盖 / 新增</b><span class="small muted">保留现有数据；ID 相同的资产用云端内容覆盖，云端独有的会新增</span></button>' +
          '<button class="btn btn-block btn-danger mode-btn" data-mode="replace">' +
            '<b>清除当前数据后更新</b><span class="small muted">先清空本机全部资产，再写入云端内容</span></button>' +
          '</div>',
        footer: '<button class="btn" data-x>取消</button>',
        onMount: function (api) {
          UI.$$('[data-mode]', api.el).forEach(function (b) {
            b.addEventListener('click', function () {
              const mode = b.dataset.mode;
              api.close();
              V.settings.restoreFrom(name, mode);
            });
          });
        }
      });
    },

    restoreFrom: async function (name, mode) {
      UI.toast('正在下载云端备份…');
      let obj;
      try {
        obj = await g.WebDAV.download(name);
      } catch (e) {
        UI.toast(e.message, 'err');
        return;
      }
      try {
        const summary = await Store.importJSON(obj, mode);
        await Store.set('lastBackupAt', U.nowISO());
        UI.toast('恢复完成：' + summary.items + ' 件物品、' + (summary.images || 0) + ' 张图片', 'ok');
        if (g.App) g.App.go('#/dashboard'); else V.settings.render();
      } catch (e) {
        UI.toast('恢复失败：' + (e.message || '数据格式异常'), 'err');
      }
    },

    toggleLock: function () {
      const s = Store.settings;
      if (s.lockEnabled) {
        UI.modal({
          title: '关闭密码锁',
          body: '<div class="field"><label>请输入当前密码</label><input type="password" id="oldPin" inputmode="numeric"></div>',
          footer: '<button class="btn" data-x>取消</button><button class="btn btn-danger" data-ok>关闭</button>',
          onMount: function (api) {
            api.el.querySelector('[data-ok]').addEventListener('click', async function () {
              const v = api.el.querySelector('#oldPin').value;
              const h = await U.hashPin(v, s.pinSalt);
              if (h !== s.pinHash) return UI.toast('密码不正确', 'err');
              await Store.set('lockEnabled', false);
              await Store.set('pinHash', '');
              api.close(); UI.toast('已关闭密码锁', 'ok'); V.settings.render();
              if (g.App) g.App.refreshChrome();
            });
          }
        });
        return;
      }
      UI.modal({
        title: '设置访问密码',
        body: '<div class="field"><label>输入 4-12 位密码</label><input type="password" id="p1" inputmode="numeric" maxlength="12"></div>' +
          '<div class="field" style="margin-top:10px"><label>再次输入</label><input type="password" id="p2" inputmode="numeric" maxlength="12"></div>' +
          '<div class="hint">密码仅保存在本机，遗忘后只能清空数据重置。</div>',
        footer: '<button class="btn" data-x>取消</button><button class="btn btn-primary" data-ok>启用</button>',
        onMount: function (api) {
          api.el.querySelector('[data-ok]').addEventListener('click', async function () {
            const p1 = api.el.querySelector('#p1').value.trim();
            const p2 = api.el.querySelector('#p2').value.trim();
            if (p1.length < 4) return UI.toast('密码至少 4 位', 'err');
            if (p1 !== p2) return UI.toast('两次输入不一致', 'err');
            const salt = Math.random().toString(36).slice(2, 12);
            const hash = await U.hashPin(p1, salt);
            await Store.set('pinSalt', salt);
            await Store.set('pinHash', hash);
            await Store.set('lockEnabled', true);
            api.close(); UI.toast('密码锁已启用', 'ok'); V.settings.render();
            if (g.App) g.App.refreshChrome();
          });
        }
      });
    }
  };
})(window);
