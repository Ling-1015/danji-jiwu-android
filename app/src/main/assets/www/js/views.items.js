/* ===== 物品：列表 / 表单 / 详情 ===== */
(function (g) {
  'use strict';
  const V = g.Views = g.Views || {};

  const SORTS = [
    { v: 'updated_desc', t: '最近更新' },
    { v: 'created_desc', t: '最近添加' },
    { v: 'purchase_desc', t: '购买时间 ↓' },
    { v: 'purchase_asc', t: '购买时间 ↑' },
    { v: 'price_desc', t: '购入金额 ↓' },
    { v: 'price_asc', t: '购入金额 ↑' },
    { v: 'name_asc', t: '名称 A→Z' }
  ];

  const state = {
    q: '', cat: '', loc: '', chan: '', tag: '', status: '', priceMin: '', priceMax: '',
    dateFrom: '', dateTo: '', sort: 'purchase_desc', batch: false
  };
  let selected = new Set();

  function catIdsOf(id) {
    return [id].concat(Store.descendantsOf(Store.categories, id).map(function (x) { return x.id; }));
  }
  function locIdsOf(id) {
    return [id].concat(Store.descendantsOf(Store.locations, id).map(function (x) { return x.id; }));
  }
  function chanIdsOf(id) {
    return [id].concat(Store.descendantsOf(Store.channels, id).map(function (x) { return x.id; }));
  }

  function filtered() {
    const q = state.q.trim().toLowerCase();
    let list = Store.activeItems();
    if (q) {
      list = list.filter(function (i) {
        const hay = [
          i.name, i.note, Store.locName(i.locationId), Store.catName(i.categoryId), Store.channelName(i.channelId),
          (i.tags || []).map(Store.tagName.bind(Store)).join(' ')
        ].join(' ').toLowerCase();
        return hay.indexOf(q) >= 0;
      });
    }
    if (state.cat) {
      const ids = catIdsOf(state.cat);
      list = list.filter(function (i) { return ids.indexOf(i.categoryId) >= 0; });
    }
    if (state.loc) {
      const ids = locIdsOf(state.loc);
      list = list.filter(function (i) { return ids.indexOf(i.locationId) >= 0; });
    }
    if (state.chan) {
      const ids = chanIdsOf(state.chan);
      list = list.filter(function (i) { return ids.indexOf(i.channelId) >= 0; });
    }
    if (state.tag) list = list.filter(function (i) { return (i.tags || []).indexOf(state.tag) >= 0; });
    if (state.status) list = list.filter(function (i) { return i.status === state.status; });
    if (state.priceMin !== '') list = list.filter(function (i) { return U.num(i.price) >= U.num(state.priceMin); });
    if (state.priceMax !== '') list = list.filter(function (i) { return U.num(i.price) <= U.num(state.priceMax); });
    if (state.dateFrom) list = list.filter(function (i) { return i.purchaseDate && i.purchaseDate >= state.dateFrom; });
    if (state.dateTo) list = list.filter(function (i) { return i.purchaseDate && i.purchaseDate <= state.dateTo; });

    const cmp = {
      updated_desc: function (a, b) { return String(b.updatedAt).localeCompare(String(a.updatedAt)); },
      created_desc: function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); },
      purchase_desc: function (a, b) { return String(b.purchaseDate || '').localeCompare(String(a.purchaseDate || '')) || String(b.createdAt).localeCompare(String(a.createdAt)); },
      purchase_asc: function (a, b) { return String(a.purchaseDate || '9999').localeCompare(String(b.purchaseDate || '9999')); },
      price_desc: function (a, b) { return U.itemPurchaseTotal(b) - U.itemPurchaseTotal(a); },
      price_asc: function (a, b) { return U.itemPurchaseTotal(a) - U.itemPurchaseTotal(b); },
      name_asc: function (a, b) { return String(a.name).localeCompare(String(b.name), 'zh'); }
    }[state.sort] || function () { return 0; };

    return list.slice().sort(cmp);
  }

  function itemCard(it) {
    const thumb = Store.thumbOf(it);
    const amt = U.itemPurchaseTotal(it);   // 清单展示购入金额（原价×数量 + 费用明细）
    const qty = U.itemQty(it);
    const uDays = U.usageDays(it);
    const checked = selected.has(it.id);
    const byUsage = it.valueMode === 'usage';
    const usedCount = U.itemUsedCount(it);
    const costMeta = U.itemCostUnit(it);
    const ex = U.expireInfo(it, U.num(Store.get('warrantyNoticeDays'), 30));
    return '<div class="item-card' + (ex && ex.expired ? ' expired' : '') + '" data-id="' + it.id + '">' +
      (state.batch ? '<input type="checkbox" data-check ' + (checked ? 'checked' : '') + ' style="width:18px;height:18px;flex:0 0 18px;pointer-events:none" tabindex="-1">' : '') +
      '<div class="thumb">' + (thumb ? '<img src="' + thumb + '" alt="">' : UI.iconFor(it)) + '</div>' +
      '<div class="item-main">' +
        '<div class="nm">' + U.esc(it.name) + '</div>' +
        '<div class="meta">' + U.esc(Store.catName(it.categoryId)) + ' · ' + U.esc(Store.locName(it.locationId)) +
          (byUsage ? (usedCount ? ' · 已用 ' + usedCount + ' 次' : ' · 按次数计费') : (uDays ? ' · 已用 ' + uDays + ' 天' : '')) + '</div>' +
        '<div class="item-badges">' + UI.itemStatusPill(it) +
          (ex ? '<span class="pill ' + ex.cls + '">' + ex.text + '</span>' : '') +
        '</div>' +
      '</div>' +
      '<div class="item-side">' +
        '<div class="amt"><i class="amt-k">购入</i>¥' + U.money(amt) + '</div>' +
        '<div class="qty">' + (byUsage
          ? (usedCount ? '¥' + U.money(U.itemDailyCost(it)) + '/' + costMeta.unit : '未填次数')
          : (uDays ? '¥' + U.money(U.itemDailyCost(it)) + '/天' : (qty > 1 ? '×' + qty : U.fmtDate(it.purchaseDate)))) + '</div>' +
        (U.itemPayMode(it) === 'installment' && U.itemInstMonthly(it)
          ? '<div class="qty">分期 ¥' + U.money(U.itemInstMonthly(it)) + ' ×' + U.itemInstMonths(it) + '</div>'
          : '') +
      '</div>' +
    '</div>';
  }

  function activeFilterCount() {
    let n = 0;
    ['cat', 'loc', 'chan', 'tag', 'status', 'priceMin', 'priceMax', 'dateFrom', 'dateTo'].forEach(function (k) {
      if (state[k] !== '') n++;
    });
    return n;
  }

  V.items = {
    state: state,

    render: function () {
      const list = filtered();
      const total = list.reduce(function (s, i) { return s + U.itemPurchaseTotal(i); }, 0);
      const fcount = activeFilterCount();

      const catChips = ['<button class="chip ' + (state.cat === '' ? 'active' : '') + '" data-cat="">全部</button>']
        .concat(Store.childrenOf(Store.categories, '').map(function (c) {
          return '<button class="chip ' + (state.cat === c.id ? 'active' : '') + '" data-cat="' + c.id + '">' +
            (c.icon ? '<i class="chip-ico">' + c.icon + '</i>' : '') + U.esc(c.name) + '</button>';
        })).join('');

      const allCats = Store.childrenOf(Store.categories, '');

      document.getElementById('view').innerHTML =
        '<div class="toolbar">' +
          '<div class="search-box"><input type="search" id="qInput" placeholder="搜索名称、备注、位置、标签" value="' + U.esc(state.q) + '"></div>' +
          '<select id="sortSel" style="width:auto;min-width:118px">' + SORTS.map(function (s) {
            return '<option value="' + s.v + '"' + (state.sort === s.v ? ' selected' : '') + '>' + s.t + '</option>';
          }).join('') + '</select>' +
          '<button class="btn btn-sm" id="filterBtn">筛选' + (fcount ? ' · ' + fcount : '') + '</button>' +
          '<button class="btn btn-sm" id="batchBtn">' + (state.batch ? '退出批量' : '批量') + '</button>' +
          '<button class="btn btn-sm btn-primary only-desktop" id="addBtn">+ 记一件</button>' +
        '</div>' +
        '<div class="chip-row" id="catChips">' + catChips + '</div>' +
        '<div class="row small muted" style="margin:12px 2px 10px">' +
          '<span>' + list.length + ' 件在册</span><span>·</span><span>购入合计 ¥' + U.money(total) + '</span>' +
          (selected.size ? '<span class="spacer"></span><b style="color:var(--pri)">已选 ' + selected.size + '</b>' : '') +
        '</div>' +
        (list.length ? '<div class="item-list">' + list.map(itemCard).join('') + '</div>'
          : UI.empty('🔍', allCats.length ? '没有匹配的物品' : '还没有记录任何物品',
              state.q || fcount ? '试试换个关键词或清空筛选' : '点右下角「+」开始记录你的第一件固定资产',
              '<button class="btn btn-primary" id="addBtn2">+ 记一件</button>')) +
        (selected.size ? '<div class="row" style="position:fixed;left:50%;transform:translateX(-50%);bottom:96px;background:var(--bg-elev);border:1px solid var(--bd);box-shadow:var(--shadow-lg);padding:8px;border-radius:14px;z-index:45;gap:6px">' +
          '<button class="btn btn-sm" data-bulk="loc">移动位置</button>' +
          '<button class="btn btn-sm" data-bulk="tag">打标签</button>' +
          '<button class="btn btn-sm" data-bulk="status">改状态</button>' +
          '<button class="btn btn-sm btn-danger" data-bulk="del">删除</button>' +
        '</div>' : '');

      const self = this;
      document.getElementById('qInput').addEventListener('input', U.debounce(function (e) {
        state.q = e.target.value;
        const pos = e.target.selectionStart;
        self.render();
        const ni = document.getElementById('qInput');
        ni.focus(); ni.setSelectionRange(pos, pos);
      }, 220));

      document.getElementById('sortSel').addEventListener('change', function (e) { state.sort = e.target.value; self.render(); });
      document.getElementById('filterBtn').addEventListener('click', function () { self.openFilters(); });
      document.getElementById('batchBtn').addEventListener('click', function () {
        state.batch = !state.batch; selected.clear(); self.render();
      });
      ['addBtn', 'addBtn2'].forEach(function (id) {
        const b = document.getElementById(id);
        if (b) b.addEventListener('click', function () { self.openForm(); });
      });

      UI.$$('#catChips .chip').forEach(function (c) {
        c.addEventListener('click', function () { state.cat = c.dataset.cat; self.render(); });
      });

      UI.$$('.item-card').forEach(function (card) {
        card.addEventListener('click', function (e) {
          const id = card.dataset.id;
          if (state.batch) {
            if (selected.has(id)) selected.delete(id); else selected.add(id);
            self.render();
            return;
          }
          if (e.target.closest('[data-check]')) return;
          location.hash = '#/item/' + id;
        });
      });

      UI.$$('[data-bulk]').forEach(function (b) {
        b.addEventListener('click', function () { self.bulk(b.dataset.bulk); });
      });
    },

    openFilters: function () {
      const self = this;
      const body =
        '<div class="form-grid">' +
          '<div class="field"><label>分类</label><select id="fCat">' + UI.treeOptions(Store.categories, state.cat, { emptyLabel: '全部分类' }) + '</select></div>' +
          '<div class="field"><label>存放位置</label><select id="fLoc">' + UI.treeOptions(Store.locations, state.loc, { emptyLabel: '全部位置' }) + '</select></div>' +
          '<div class="field"><label>购买渠道</label><select id="fChanF">' + UI.treeOptions(Store.channels, state.chan, { emptyLabel: '全部渠道' }) + '</select></div>' +
          '<div class="field"><label>标签</label><select id="fTag"><option value="">全部标签</option>' +
            Store.tags.map(function (t) { return '<option value="' + t.id + '"' + (state.tag === t.id ? ' selected' : '') + '>' + U.esc(t.name) + '</option>'; }).join('') + '</select></div>' +
          '<div class="field"><label>状态</label><select id="fStatus"><option value="">全部状态</option>' +
            Store.statusList.map(function (x) { return '<option value="' + x.key + '"' + (state.status === x.key ? ' selected' : '') + '>' + U.esc(x.label) + '</option>'; }).join('') + '</select></div>' +
          '<div class="field"><label>单价区间</label><div class="inline-inputs">' +
            '<input type="number" id="fMin" placeholder="最低" value="' + U.esc(state.priceMin) + '">' +
            '<span class="muted">—</span>' +
            '<input type="number" id="fMax" placeholder="最高" value="' + U.esc(state.priceMax) + '"></div></div>' +
          '<div class="field"><label>购买时间</label><div class="inline-inputs">' +
            '<input type="date" id="fFrom" value="' + U.esc(state.dateFrom) + '">' +
            '<input type="date" id="fTo" value="' + U.esc(state.dateTo) + '"></div></div>' +
        '</div>';
      UI.modal({
        title: '筛选条件',
        body: body,
        footer: '<button class="btn" data-reset>重置</button><span class="spacer"></span><button class="btn" data-x>取消</button><button class="btn btn-primary" data-apply>应用</button>',
        onMount: function (api) {
          api.el.querySelector('[data-reset]').addEventListener('click', function () {
            ['cat', 'loc', 'chan', 'tag', 'status', 'priceMin', 'priceMax', 'dateFrom', 'dateTo'].forEach(function (k) { state[k] = ''; });
            api.close(); self.render();
          });
          api.el.querySelector('[data-apply]').addEventListener('click', function () {
            const q = function (id) { return api.el.querySelector('#' + id).value; };
            state.cat = q('fCat'); state.loc = q('fLoc'); state.chan = q('fChanF'); state.tag = q('fTag'); state.status = q('fStatus');
            state.priceMin = q('fMin'); state.priceMax = q('fMax');
            state.dateFrom = q('fFrom'); state.dateTo = q('fTo');
            api.close(); self.render();
          });
        }
      });
    },

    bulk: async function (kind) {
      const ids = Array.from(selected);
      if (!ids.length) return;
      const self = this;
      if (kind === 'loc') {
        UI.modal({
          title: '批量移动到位置',
          body: '<div class="field"><label>目标位置</label><select id="bLoc">' + UI.treeOptions(Store.locations, '', { emptyLabel: '未指定' }) + '</select></div>',
          footer: '<button class="btn" data-x>取消</button><button class="btn btn-primary" data-ok>确定</button>',
          onMount: function (api) {
            api.el.querySelector('[data-ok]').addEventListener('click', async function () {
              const v = api.el.querySelector('#bLoc').value;
              for (const id of ids) { await Store.saveItem({ id: id, locationId: v }); }
              api.close(); selected.clear(); UI.toast('已移动 ' + ids.length + ' 件', 'ok'); self.render();
            });
          }
        });
      } else if (kind === 'tag') {
        UI.modal({
          title: '批量打标签',
          body: '<div class="field"><label>选择标签</label><div class="tag-picker" id="bTags">' +
            Store.tags.map(function (t) { return '<button class="tag-opt" data-t="' + t.id + '">' + U.esc(t.name) + '</button>'; }).join('') +
            '</div><div class="hint">点选需要添加的标签（可多选）</div></div>',
          footer: '<button class="btn" data-x>取消</button><button class="btn btn-primary" data-ok>确定</button>',
          onMount: function (api) {
            const picked = new Set();
            UI.$$('#bTags .tag-opt', api.el).forEach(function (b) {
              b.addEventListener('click', function () {
                if (picked.has(b.dataset.t)) picked.delete(b.dataset.t); else picked.add(b.dataset.t);
                b.classList.toggle('on');
              });
            });
            api.el.querySelector('[data-ok]').addEventListener('click', async function () {
              if (!picked.size) return UI.toast('请先选择标签');
              for (const id of ids) {
                const it = Store.getItem(id); if (!it) continue;
                const tags = Array.from(new Set((it.tags || []).concat(Array.from(picked))));
                await Store.saveItem({ id: id, tags: tags });
              }
              api.close(); selected.clear(); UI.toast('已处理 ' + ids.length + ' 件', 'ok'); self.render();
            });
          }
        });
      } else if (kind === 'status') {
        UI.modal({
          title: '批量修改状态',
          body: '<div class="field"><label>新状态</label><select id="bStatus">' +
            Store.statusList.map(function (x) { return '<option value="' + x.key + '">' + U.esc(x.label) + '</option>'; }).join('') +
            '</select></div>',
          footer: '<button class="btn" data-x>取消</button><button class="btn btn-primary" data-ok>确定</button>',
          onMount: function (api) {
            api.el.querySelector('[data-ok]').addEventListener('click', async function () {
              const v = api.el.querySelector('#bStatus').value;
              for (const id of ids) await Store.saveItem({ id: id, status: v });
              api.close(); selected.clear(); UI.toast('已更新 ' + ids.length + ' 件', 'ok'); self.render();
            });
          }
        });
      } else if (kind === 'del') {
        const ok = await UI.confirm('确定将选中的 <b>' + ids.length + '</b> 件物品移入回收站？', { danger: true, okText: '移入回收站' });
        if (!ok) return;
        for (const id of ids) await Store.softDelete(id);
        selected.clear(); UI.toast('已移入回收站', 'ok'); self.render();
      }
    },

    /* ---------------- 表单 ---------------- */
    /* 出售 / 处置表单：详情页与盘点共用
       opts.onSaved(rec) 保存成功后回调；不传则刷新详情页 */
    openDispose: function (itemId, opts) {
      const self = this;
      const it = Store.getItem(itemId);
      if (!it) { UI.toast('物品不存在', 'err'); return; }
      const o = opts || {};
      const done = U.itemDisposalIncome(it) > 0;
      UI.modal({
        title: done ? '补记出售 / 处置' : '出售 / 处置',
        body: '<div class="form-grid">' +
          '<div class="field"><label>处置方式</label><select id="dType"><option value="sold">出售</option><option value="discarded">丢弃</option><option value="gift">赠送</option></select></div>' +
          '<div class="field"><label>日期</label><input type="date" id="dDate" value="' + U.todayISO() + '"></div>' +
          '<div class="field"><label>成交金额（元）</label><input type="number" id="dPrice" step="0.01" min="0" placeholder="0.00"></div>' +
          '<div class="field"><label>对方</label><input type="text" id="dBuyer" placeholder="买家 / 平台"></div>' +
          '<div class="field full"><label>备注</label><input type="text" id="dNote" placeholder="选填"></div>' +
          '<div class="field full"><div class="hint">' +
            (done ? '该物品已有处置记录，本次金额会累加到已处置收入。' : '') +
            '确认后物品移出「在册资产」，成交金额抵减购机成本，日均成本按「（购入 − 处置收入）÷ 使用天数」重算。</div></div></div>',
        footer: '<button class="btn" data-x>取消</button><button class="btn btn-primary" data-ok>确认处置</button>',
        onMount: function (api) {
          api.el.querySelector('[data-ok]').addEventListener('click', async function () {
            const type = api.el.querySelector('#dType').value;
            const rec = {
              id: U.uid('ds'), type: type === 'sold' ? '出售' : type === 'gift' ? '赠送' : '丢弃',
              date: api.el.querySelector('#dDate').value,
              price: U.num(api.el.querySelector('#dPrice').value),
              buyer: api.el.querySelector('#dBuyer').value.trim(),
              note: api.el.querySelector('#dNote').value.trim()
            };
            const cur = Store.getItem(itemId);
            await Store.saveItem({
              id: itemId,
              disposals: (cur.disposals || []).concat([rec]),
              status: type === 'sold' ? 'sold' : 'discarded'
            });
            api.close();
            UI.toast('已记录处置', 'ok');
            if (typeof o.onSaved === 'function') o.onSaved(rec);
            else self.renderDetail(itemId);
          });
        }
      });
    },

    openForm: function (itemId, preset) {
      const self = this;
      const isNew = !itemId;
      const it = isNew ? Object.assign({
        name: '', categoryId: Store.get('lastCatId') || '', locationId: Store.get('lastLocId') || '',
        channelId: Store.get('lastChanId') || '',
        purchaseDate: '', startUseDate: '', price: '', qty: 1, tags: [], status: 'inuse',
        warrantyEnd: '', valueMode: 'none', currentValue: '', depRate: 0, depUnit: 'year',
        fees: [], usedCount: '', totalCount: '', note: '', insurance: null
      }, preset || {}) : Object.assign({}, Store.getItem(itemId));

      const pendingFiles = [];
      const pendingUrls = [];

      const statusBtns = Store.statusList.map(function (x) {
        return '<button class="tag-opt' + (Store.displayStatus(it) === x.key ? ' on' : '') + '" data-status="' + x.key + '">' + U.esc(x.label) + '</button>';
      }).join('');

      const tagBtns = Store.tags.map(function (t) {
        return '<button class="tag-opt' + ((it.tags || []).indexOf(t.id) >= 0 ? ' on' : '') + '" data-tag="' + t.id + '">' + U.esc(t.name) + '</button>';
      }).join('');

      const body =
        '<div class="form-grid">' +
          '<div class="field full"><label>物品名称 <span class="req">*</span></label>' +
            '<input type="text" id="fName" value="' + U.esc(it.name) + '" placeholder="如：MacBook Pro 14 寸" autocomplete="off"></div>' +

          '<div class="field"><label>分类</label><div class="inline-inputs">' +
            '<select id="fCat">' + UI.treeOptions(Store.categories, it.categoryId, { emptyLabel: '未分类' }) + '</select>' +
            '<button class="mini-btn" id="newCat" title="新建分类">＋</button></div></div>' +

          '<div class="field"><label>存放位置</label><div class="inline-inputs">' +
            '<select id="fLoc">' + UI.treeOptions(Store.locations, it.locationId, { emptyLabel: '未指定' }) + '</select>' +
            '<button class="mini-btn" id="newLoc" title="新建位置">＋</button></div></div>' +

          '<div class="field"><label>购买日期 <span class="req">*</span></label><input type="date" id="fDate" value="' + U.esc(it.purchaseDate || '') + '"></div>' +

          '<div class="field"><label>开始使用日期</label><input type="date" id="fUse" value="' + U.esc(it.startUseDate || '') + '">' +
            '<div class="hint">留空则默认等于购买日期，可单独指定</div></div>' +

          '<div class="field"><label>到期时间</label><input type="date" id="fExpire" value="' + U.esc(it.expireDate || '') + '">' +
            '<div class="hint">选填，如会员、耗材、食品的有效期。到期后日均成本冻结在到期日，不再往后摊薄</div></div>' +

          '<div class="field"><label>购买渠道 <span class="req">*</span></label><div class="inline-inputs">' +
            '<select id="fChan">' + UI.treeOptions(Store.channels, it.channelId, { emptyLabel: '未记录' }) + '</select>' +
            '<button class="mini-btn" id="newChan" title="新建购买渠道">＋</button></div></div>' +

          '<div class="field"><label>商品原价（元） <span class="req">*</span></label><input type="number" id="fPrice" step="0.01" min="0" value="' + (it.price === '' ? '' : U.num(it.price)) + '" placeholder="0.00"></div>' +

          '<div class="field"><label>数量</label><input type="number" id="fQty" min="1" step="1" value="' + U.itemQty(it) + '"></div>' +

          '<div class="field full"><label>费用明细</label>' +
            '<div class="fee-list" id="feeList"></div>' +
            '<div class="row" style="margin-top:8px;align-items:center">' +
              '<button class="btn btn-sm" id="feeAdd" type="button">＋ 添加一行</button>' +
              '<span class="spacer"></span>' +
              '<span class="small muted" id="feeSum">费用合计 ¥0.00</span>' +
            '</div>' +
            '<div class="hint">正数＝手续费、运费、延保等支出；负数＝国补、省补、店铺折扣等减免。购买金额 = 原价 × 数量 + 费用合计</div>' +
          '</div>' +

          '<div class="field"><label>付款方式</label>' +
            '<div class="seg" id="fPayMode">' +
              '<button type="button" data-pm="full">全款</button>' +
              '<button type="button" data-pm="installment">分期</button>' +
            '</div></div>' +

          '<div class="field" id="wrapInst" style="display:none"><label>分期月份</label>' +
            '<input type="number" id="fInstM" min="1" step="1" value="' + (it.installMonths ? U.itemInstMonths(it) : '') + '" placeholder="如 12">' +
            '<div class="hint" id="instHint">填写月份后自动算出每月分期金额</div></div>' +

          '<div class="field"><label>状态</label><div class="tag-picker" id="fStatus">' + statusBtns + '</div>' +
            '<div class="hint">' + (U.itemExpired(it) && it.status !== 'expired' && !it.statusLocked
              ? '该物品已过到期日，清单与详情会显示为「已过期」；手动选一个状态即可覆盖。'
              : '到期日过后若未手动指定状态，会自动显示为「已过期」。') + '</div></div>' +

          '<div class="field full"><label>标签</label><div class="tag-picker" id="fTags">' + tagBtns +
            '<button class="tag-opt" id="newTag">＋ 新标签</button></div></div>' +

          '<div class="field"><label>当前估值方式</label>' +
            '<div class="seg" id="fValueMode">' +
              '<button data-vm="none" class="' + (it.valueMode === 'none' || !it.valueMode ? 'on' : '') + '">按购买价</button>' +
              '<button data-vm="manual" class="' + (it.valueMode === 'manual' ? 'on' : '') + '">手动填写</button>' +
              '<button data-vm="auto" class="' + (it.valueMode === 'auto' ? 'on' : '') + '">折旧计算</button>' +
              '<button data-vm="usage" class="' + (it.valueMode === 'usage' ? 'on' : '') + '">按使用次数</button>' +
            '</div></div>' +

          '<div class="field" id="wrapManual"><label>当前估值（单价）</label>' +
            '<input type="number" id="fCur" step="0.01" min="0" value="' + (it.currentValue === '' ? '' : U.num(it.currentValue)) + '" placeholder="' + U.num(it.price) + '"></div>' +

          '<div class="field" id="wrapAuto"><label>折旧率（% / <span id="depUnitLabel">年</span>）</label>' +
            '<input type="number" id="fDep" step="0.01" min="0" value="' + U.num(it.depRate) + '">' +
            '<div class="seg" id="fDepUnit" style="margin-top:8px">' +
              '<button data-du="day">按天</button><button data-du="month">按月</button><button data-du="year">按年</button>' +
            '</div>' +
            '<div class="hint" id="depHint"></div></div>' +

          '<div class="field" id="wrapUsage" style="display:none"><label>已使用次数 / 预计总次数</label>' +
            '<div class="row" style="gap:8px">' +
              '<input type="number" id="fUsed" min="0" step="1" style="flex:1" value="' + (it.usedCount === '' || it.usedCount == null ? '' : U.num(it.usedCount)) + '" placeholder="已用次数">' +
              '<input type="number" id="fTotal" min="0" step="1" style="flex:1" value="' + (it.totalCount === '' || it.totalCount == null ? '' : U.num(it.totalCount)) + '" placeholder="预计总次数">' +
            '</div>' +
            '<div class="hint">按「剩余次数 ÷ 预计总次数」折算当前估值；次均成本 = 净成本 ÷ 已用次数</div></div>' +

          '<div class="field full" id="calcPreview" style="background:var(--bg-soft);border-radius:10px;padding:10px 12px;font-size:12px;line-height:1.9"></div>' +

          '<div class="field"><label>保修截止日</label><input type="date" id="fWarranty" value="' + U.esc(it.warrantyEnd || '') + '"><div class="hint">留空表示无保修信息</div></div>' +

          '<div class="field"><label>保险到期日</label><input type="date" id="fInsExpiry" value="' + U.esc(it.insurance && it.insurance.expiry || '') + '"><div class="hint">选填，到期前会提醒</div></div>' +

          '<div class="field"><label>保险公司</label><input type="text" id="fInsCompany" value="' + U.esc(it.insurance && it.insurance.company || '') + '" placeholder="选填"></div>' +
          '<div class="field"><label>保单号</label><input type="text" id="fInsNo" value="' + U.esc(it.insurance && it.insurance.policyNo || '') + '" placeholder="选填"></div>' +

          '<div class="field full"><label>备注</label><textarea id="fNote" placeholder="型号、序列号、购买渠道……">' + U.esc(it.note || '') + '</textarea></div>' +

          '<div class="field full"><label>照片（实物图 / 发票 / 保修卡）</label>' +
            '<div class="gallery" id="fGallery" style="margin-bottom:8px"></div>' +
            '<div class="uploader" id="fUpload">📷 点击添加图片（可多选）</div>' +
            '<input type="file" id="fFile" accept="image/*" multiple hidden>' +
          '</div>' +
        '</div>';

      UI.modal({
        title: isNew ? '记一件物品' : '编辑物品',
        wide: true,
        body: body,
        footer: '<button class="btn" data-x>取消</button><button class="btn btn-primary" data-save>保存</button>',
        onMount: function (api) {
          const q = function (id) { return api.el.querySelector('#' + id); };
          let curStatus = it.status || 'inuse';
          let statusTouched = false;   // 用户手动点过状态按钮 → 到期后不再自动改「已过期」
          const pickedTags = new Set(it.tags || []);
          let valueMode = it.valueMode || 'none';
          let depUnit = it.depUnit || 'year';
          let payMode = U.itemPayMode(it);
          // 费用明细（可多行，正数支出 / 负数减免）
          let fees = (it.fees || []).map(function (f) {
            return { id: (f && f.id) || U.uid('fee'), name: String((f && f.name) || ''), amount: (f && f.amount != null) ? f.amount : '' };
          });

          const feeTotal = function () {
            return fees.reduce(function (s, f) { return s + U.num(f.amount); }, 0);
          };
          const feeText = function (v) {
            return v < 0 ? '−¥' + U.money(Math.abs(v)) : '¥' + U.money(v);
          };
          const updateFeeSum = function () {
            const el = q('feeSum');
            if (el) el.textContent = '费用合计 ' + feeText(feeTotal());
          };

          const renderFees = function () {
            const list = q('feeList');
            if (!list) return;
            list.innerHTML = fees.map(function (f, i) {
              return '<div class="fee-row" data-i="' + i + '">' +
                '<input type="text" class="fee-name" value="' + U.esc(f.name) + '" placeholder="如：手续费 / 国补">' +
                '<input type="number" class="fee-amt" step="0.01" value="' + (f.amount === '' ? '' : U.num(f.amount)) + '" placeholder="正数支出 / 负数减免">' +
                '<button type="button" class="mini-btn fee-del" title="删除这一行">✕</button></div>';
            }).join('');
            updateFeeSum();
          };

          const syncValueMode = function () {
            q('wrapManual').style.display = valueMode === 'manual' ? '' : 'none';
            q('wrapAuto').style.display = valueMode === 'auto' ? '' : 'none';
            q('wrapUsage').style.display = valueMode === 'usage' ? '' : 'none';
            q('calcPreview').style.display = 'none';
            updatePreview();
          };

          const syncPayMode = function () {
            UI.$$('#fPayMode button', api.el).forEach(function (x) { x.classList.toggle('on', x.dataset.pm === payMode); });
            q('wrapInst').style.display = payMode === 'installment' ? '' : 'none';
            updatePreview();
          };

          // 实时算「购买金额 / 使用天数或次数 / 当前估值 / 摊薄成本」
          const updatePreview = function () {
            const box = q('calcPreview');
            if (!box) return;
            const qty = Math.max(1, U.num(q('fQty').value, 1));
            const price = U.num(q('fPrice').value);
            const tmp = {
              price: price, qty: qty,
              purchaseDate: q('fDate').value, startUseDate: q('fUse').value,
              expireDate: q('fExpire').value,
              payMode: payMode, installMonths: U.num(q('fInstM').value),
              valueMode: valueMode, currentValue: U.num(q('fCur').value),
              depRate: U.num(q('fDep').value), depUnit: depUnit,
              usedCount: U.num(q('fUsed').value), totalCount: U.num(q('fTotal').value),
              fees: fees.map(function (f) { return { amount: U.num(f.amount) }; })
            };
            const pt = U.itemPriceTotal(tmp);
            const ft = U.itemFeeTotal(tmp);
            const buy = U.itemPurchaseTotal(tmp);
            const head = '购买金额 <b class="mono" style="color:var(--pri)">' + feeText(buy) + '</b>' +
              '<span class="muted">（原价 ¥' + U.money(price) + ' × ' + qty + ' = ¥' + U.money(pt) +
              (ft ? '，费用 ' + feeText(ft) : '，无费用') + '）</span>';

            // 每月分期 + 到期提示
            const instM = U.itemInstMonths(tmp);
            const instLine = payMode === 'installment'
              ? (instM ? '<br>分期 <b class="mono">' + instM + '</b> 个月，每月 <b class="mono" style="color:var(--pri)">¥' + U.money(U.itemInstMonthly(tmp)) + '</b>' : '')
              : '';
            const instHint = q('instHint');
            if (instHint) {
              instHint.textContent = instM
                ? '每月 ¥' + U.money(buy / instM) + '（' + instM + ' 期，共 ¥' + U.money(buy) + '）'
                : '填写月份后自动算出每月分期金额';
            }
            const exTmp = U.expireInfo(tmp, U.num(Store.get('warrantyNoticeDays'), 30));
            const exLine = exTmp ? '<br>到期 ' + U.fmtDate(exTmp.date) + ' <span class="pill ' + exTmp.cls + '">' + exTmp.text + '</span>' +
              (exTmp.expired ? '<span class="muted"> · 已停止摊薄</span>' : '') : '';

            const unit = U.itemUnitValue(tmp);
            const unitTxt = '<br>当前估值 <b class="mono">¥' + U.money(unit) + '</b> / 件' +
              (qty > 1 ? '（合计 ¥' + U.money(unit * qty) + '）' : '');

            if (valueMode === 'usage') {
              const used = U.itemUsedCount(tmp);
              const total = U.itemTotalCount(tmp);
              const cp = U.itemDailyCost(tmp);
              box.innerHTML = head + instLine +
                '<br>已用 <b class="mono">' + used + '</b> 次 ／ 预计 <b class="mono">' + total + '</b> 次' +
                (total ? '（剩 <b class="mono">' + Math.max(0, total - used) + '</b> 次）' : '') +
                unitTxt +
                '<br>次均成本 <b class="mono" style="color:var(--pri)">¥' + U.money(cp) + '</b> / 次' +
                (used ? '' : '<br><span class="muted">填写「已使用次数」后才会算出次均成本</span>') +
                exLine;
              box.style.display = '';
              return;
            }

            const days = U.usageDays(tmp);
            if (!days) {
              box.innerHTML = head + instLine + exLine +
                '<br><span class="muted">填写「购买日期」或「开始使用日期」后，这里会实时算出已使用天数、当前估值和日均成本。</span>';
              box.style.display = '';
              return;
            }
            const months = days / U.DEP_UNITS.month.per;
            const years = days / U.DEP_UNITS.year.per;
            const daily = U.itemDailyCost(tmp);
            box.innerHTML = head + instLine +
              '<br>已使用 <b class="mono">' + days + '</b> 天 ｜ 约 <b class="mono">' + months.toFixed(1) + '</b> 个月 ／ 约 <b class="mono">' + years.toFixed(2) + '</b> 年' +
              unitTxt +
              '<br>日均摊薄成本 <b class="mono" style="color:var(--pri)">¥' + U.money(daily) + '</b> / 天' +
              (tmp.valueMode === 'auto' ? '<br><span class="muted">按 ' + U.num(tmp.depRate) + '%/' + U.DEP_UNITS[depUnit].label + ' 折旧，已用 ' + U.usageUnits(tmp).toFixed(2) + ' ' + U.DEP_UNITS[depUnit].label + '</span>' : '') +
              exLine;
            box.style.display = '';
          };

          const syncDepUnit = function () {
            UI.$$('#fDepUnit button', api.el).forEach(function (x) { x.classList.toggle('on', x.dataset.du === depUnit); });
            q('depUnitLabel').textContent = U.DEP_UNITS[depUnit].label;
            q('depHint').textContent = '线性折旧：当前值 = 单价 ×(1 − 折旧率 × 已使用' + U.DEP_UNITS[depUnit].label + '数)，最多折到 0';
            updatePreview();
          };
          renderFees();
          syncDepUnit();
          syncValueMode();
          syncPayMode();

          // 费用明细：输入即算；新增 / 删除行即时重排
          q('feeList').addEventListener('input', function (e) {
            const row = e.target.closest ? e.target.closest('.fee-row') : null;
            if (!row) return;
            const i = +row.dataset.i;
            if (!fees[i]) return;
            if (e.target.classList.contains('fee-name')) fees[i].name = e.target.value;
            else if (e.target.classList.contains('fee-amt')) fees[i].amount = e.target.value;
            updateFeeSum();
            updatePreview();
          });
          q('feeList').addEventListener('click', function (e) {
            const btn = e.target.closest ? e.target.closest('.fee-del') : null;
            if (!btn) return;
            const row = btn.closest('.fee-row');
            if (!row) return;
            fees.splice(+row.dataset.i, 1);
            renderFees();
            updatePreview();
          });
          q('feeAdd').addEventListener('click', function () {
            fees.push({ id: U.uid('fee'), name: '', amount: '' });
            renderFees();
            const rows = q('feeList').querySelectorAll('.fee-row');
            const last = rows[rows.length - 1];
            if (last) last.querySelector('.fee-name').focus();
          });

          // 开始使用日期留空即按购买日期计算，不自动写入，避免看起来像必填
          q('fDate').addEventListener('change', function () { updatePreview(); });

          UI.$$('#fDepUnit button', api.el).forEach(function (b) {
            b.addEventListener('click', function () { depUnit = b.dataset.du; syncDepUnit(); });
          });

          ['fPrice', 'fQty', 'fDate', 'fUse', 'fExpire', 'fInstM', 'fCur', 'fDep', 'fUsed', 'fTotal'].forEach(function (id) {
            const el = q(id);
            if (el) { el.addEventListener('input', updatePreview); el.addEventListener('change', updatePreview); }
          });

          UI.$$('#fPayMode button', api.el).forEach(function (b) {
            b.addEventListener('click', function () {
              payMode = b.dataset.pm;
              syncPayMode();
              if (payMode === 'installment' && !q('fInstM').value) {
                q('fInstM').value = 12;
                updatePreview();
              }
            });
          });

          UI.$$('#fValueMode button', api.el).forEach(function (b) {
            b.addEventListener('click', function () {
              valueMode = b.dataset.vm;
              UI.$$('#fValueMode button', api.el).forEach(function (x) { x.classList.toggle('on', x === b); });
              syncValueMode();
            });
          });

          UI.$$('#fStatus .tag-opt', api.el).forEach(function (b) {
            b.addEventListener('click', function () {
              curStatus = b.dataset.status;
              statusTouched = true;
              UI.$$('#fStatus .tag-opt', api.el).forEach(function (x) { x.classList.toggle('on', x === b); });
            });
          });

          UI.$$('#fTags .tag-opt', api.el).forEach(function (b) {
            if (!b.dataset.tag) return;
            b.addEventListener('click', function () {
              const id = b.dataset.tag;
              if (pickedTags.has(id)) pickedTags.delete(id); else pickedTags.add(id);
              b.classList.toggle('on');
            });
          });

          q('newTag').addEventListener('click', async function () {
            const name = await UI.promptText({ title: '新建标签', label: '标签名称', placeholder: '如：贵重' });
            if (!name) return;
            const t = await Store.addTag(name);
            pickedTags.add(t.id);
            const btn = document.createElement('button');
            btn.className = 'tag-opt on';
            btn.dataset.tag = t.id;
            btn.textContent = t.name;
            btn.addEventListener('click', function () {
              if (pickedTags.has(t.id)) pickedTags.delete(t.id); else pickedTags.add(t.id);
              btn.classList.toggle('on');
            });
            q('fTags').insertBefore(btn, q('newTag'));
          });

          const mkNode = async function (kind, selectId) {
            const meta = Store.kindMeta(kind);
            const tips = { cat: ['新建分类', '如：家电'], loc: ['新建位置', '如：书房'], chan: ['新建购买渠道', '如：得物'] }[kind] || ['新建', ''];
            const name = await UI.promptText({ title: tips[0], label: '名称', placeholder: tips[1] });
            if (!name) return;
            const parentId = q(selectId).value || '';
            const rec = await Store.saveNode(kind, { name: name, parentId: parentId });
            q(selectId).innerHTML = UI.treeOptions(Store.nodeList(kind), rec.id, { emptyLabel: meta.empty });
            UI.toast('已新建' + meta.label, 'ok');
          };
          q('newCat').addEventListener('click', function () { mkNode('cat', 'fCat'); });
          q('newLoc').addEventListener('click', function () { mkNode('loc', 'fLoc'); });
          q('newChan').addEventListener('click', function () { mkNode('chan', 'fChan'); });

          // 图片
          const renderGallery = function () {
            const wrap = q('fGallery');
            const exist = isNew ? [] : Store.imagesOf(itemId);
            wrap.innerHTML = exist.map(function (im) {
              return '<div class="ph"><img src="' + Store.imageURL(im.id) + '" alt=""><button class="x" data-del="' + im.id + '">✕</button></div>';
            }).join('') + pendingUrls.map(function (u, i) {
              return '<div class="ph"><img src="' + u + '" alt=""><button class="x" data-delnew="' + i + '">✕</button></div>';
            }).join('');
            UI.$$('[data-del]', wrap).forEach(function (b) {
              b.addEventListener('click', async function (e) {
                e.stopPropagation();
                await Store.removeImage(b.dataset.del);
                renderGallery();
              });
            });
            UI.$$('[data-delnew]', wrap).forEach(function (b) {
              b.addEventListener('click', function () {
                const i = +b.dataset.delnew;
                URL.revokeObjectURL(pendingUrls[i]);
                pendingUrls.splice(i, 1); pendingFiles.splice(i, 1);
                renderGallery();
              });
            });
          };
          renderGallery();

          q('fUpload').addEventListener('click', function () { q('fFile').click(); });
          q('fFile').addEventListener('change', function (e) {
            const files = Array.prototype.slice.call(e.target.files || []);
            files.forEach(function (f) {
              if (!/^image\//.test(f.type)) return;
              pendingFiles.push(f);
              pendingUrls.push(URL.createObjectURL(f));
            });
            e.target.value = '';
            renderGallery();
          });

          q('fName').focus();

          api.el.querySelector('[data-save]').addEventListener('click', async function () {
            const name = q('fName').value.trim();
            if (!name) { q('fName').focus(); return UI.toast('请填写物品名称', 'err'); }
            const priceRaw = q('fPrice').value.trim();
            if (priceRaw === '') { q('fPrice').focus(); return UI.toast('请填写商品原价（0 元可填 0）', 'err'); }
            if (!q('fChan').value) { q('fChan').focus(); return UI.toast('请选择购买渠道', 'err'); }
            const pdate = q('fDate').value;
            if (!pdate) { q('fDate').focus(); return UI.toast('请选择购买日期', 'err'); }
            const useDate = q('fUse').value;   // 留空 = 按购买日期开始（usageStart 会自动回退）
            if (payMode === 'installment') {
              const m = Math.round(U.num(q('fInstM').value));
              if (m <= 0) { q('fInstM').focus(); return UI.toast('请填写分期月份（如 12）', 'err'); }
            }
            // 空行（没名称也没金额）不落库
            const cleanFees = fees.map(function (f) {
              return { id: f.id || U.uid('fee'), name: String(f.name || '').trim(), amount: U.num(f.amount) };
            }).filter(function (f) { return f.name || f.amount; });
            const payload = {
              name: name,
              categoryId: q('fCat').value,
              locationId: q('fLoc').value,
              channelId: q('fChan').value,
              purchaseDate: pdate,
              startUseDate: useDate,
              expireDate: q('fExpire').value,
              payMode: payMode,
              installMonths: payMode === 'installment' ? Math.max(1, Math.round(U.num(q('fInstM').value))) : 0,
              price: U.num(priceRaw),
              qty: Math.max(1, Math.round(U.num(q('fQty').value, 1))),
              fees: cleanFees,
              status: curStatus,
              statusLocked: statusTouched || !!it.statusLocked,
              tags: Array.from(pickedTags),
              valueMode: valueMode,
              currentValue: q('fCur').value === '' ? '' : U.num(q('fCur').value),
              depRate: U.num(q('fDep').value),
              depUnit: depUnit,
              usedCount: q('fUsed').value === '' ? 0 : Math.max(0, Math.round(U.num(q('fUsed').value))),
              totalCount: q('fTotal').value === '' ? 0 : Math.max(0, Math.round(U.num(q('fTotal').value))),
              warrantyEnd: q('fWarranty').value,
              note: q('fNote').value,
              insurance: (q('fInsCompany').value.trim() || q('fInsNo').value.trim() || q('fInsExpiry').value) ? {
                company: q('fInsCompany').value.trim(),
                policyNo: q('fInsNo').value.trim(),
                expiry: q('fInsExpiry').value
              } : null
            };
            // 编辑时必须带上原 id，否则 saveItem 会当作新增，产生重复条目
            payload.id = itemId || U.uid('i');
            const rec = await Store.saveItem(payload);
            if (pendingFiles.length) await Store.addImages(rec.id, pendingFiles);
            await Store.set('lastCatId', payload.categoryId);
            await Store.set('lastLocId', payload.locationId);
            await Store.set('lastChanId', payload.channelId);
            pendingUrls.forEach(function (u) { URL.revokeObjectURL(u); });
            UI.toast(isNew ? '已记录：' + rec.name : '已保存', 'ok');
            api.close();
            if (g.App) {
              g.App.refreshChrome();
              g.App.go(isNew ? '#/items' : '#/item/' + rec.id);
            } else {
              location.hash = isNew ? '#/items' : '#/item/' + rec.id;
            }
          });
        },
        onClose: function () {
          pendingUrls.forEach(function (u) { URL.revokeObjectURL(u); });
        }
      });
    },

    /* ---------------- 详情 ---------------- */
    renderDetail: function (id) {
      const it = Store.getItem(id);
      const view = document.getElementById('view');
      if (!it) { view.innerHTML = UI.empty('❓', '物品不存在', '可能已被删除'); return; }
      const self = this;
      const imgs = Store.imagesOf(id);
      const unit = U.itemUnitValue(it);
      const qty = U.itemQty(it);
      const purchase = U.itemPurchaseTotal(it);
      const currentTotal = unit * qty;
      const dep = purchase - currentTotal;
      const uDays = U.usageDays(it);
      const wDays = U.daysFromToday(it.warrantyEnd);
      const loans = it.loans || [];
      const mts = it.maintenances || [];
      const dls = it.disposals || [];
      const openLoan = loans.find(function (l) { return !l.returnedAt; });
      const maintCost = mts.reduce(function (s, m) { return s + U.num(m.cost); }, 0);
      const income = U.itemDisposalIncome(it);
      const netCost = U.itemNetCost(it);
      const disposedAt = U.itemDisposedAt(it);
      const dailyCost = U.itemDailyCost(it);
      const priceTotal = U.itemPriceTotal(it);
      const feeTotal = U.itemFeeTotal(it);
      const feeRows = (it.fees || []).filter(function (f) { return U.num(f && f.amount) || (f && f.name); });
      const costMeta = U.itemCostUnit(it);
      const costBasis = U.itemCostBasis(it);
      const byUsage = it.valueMode === 'usage';
      const usedCount = U.itemUsedCount(it);
      const totalCount = U.itemTotalCount(it);

      let warrantyHtml = '<span class="muted">未记录</span>';
      if (it.warrantyEnd) {
        const cls = wDays < 0 ? 'pill-danger' : wDays <= U.num(Store.get('warrantyNoticeDays'), 30) ? 'pill-warn' : 'pill-ok';
        const txt = wDays < 0 ? '已过期 ' + Math.abs(wDays) + ' 天' : '剩 ' + wDays + ' 天';
        warrantyHtml = U.fmtDate(it.warrantyEnd) + ' <span class="pill ' + cls + '">' + txt + '</span>';
      }

      // 到期时间（选填）：到期后摊薄冻结
      const ex = U.expireInfo(it, U.num(Store.get('warrantyNoticeDays'), 30));
      const expireHtml = ex
        ? U.fmtDate(ex.date) + ' <span class="pill ' + ex.cls + '">' + ex.text + '</span>'
        : '<span class="muted">未设置</span>';
      const frozenByExpire = !!ex && ex.expired && !disposedAt;

      let insHtml = '—';
      if (it.insurance && it.insurance.expiry) {
        const idays = U.daysFromToday(it.insurance.expiry);
        const icls = idays < 0 ? 'pill-danger' : idays <= U.num(Store.get('warrantyNoticeDays'), 30) ? 'pill-warn' : 'pill-ok';
        insHtml = U.fmtDate(it.insurance.expiry) + ' <span class="pill ' + icls + '">' + (idays < 0 ? '已到期' : '剩 ' + idays + ' 天') + '</span>';
      }

      view.innerHTML =
        '<div class="row" style="margin:2px 0 12px">' +
          '<button class="btn btn-sm" id="dBack">‹ 返回列表</button>' +
          '<span class="spacer"></span>' +
          '<button class="btn btn-sm" id="dEdit">编辑</button>' +
          '<button class="btn btn-sm" id="dMore">更多</button>' +
        '</div>' +
        '<div class="detail-top">' +
          '<div>' +
            '<div class="card card-pad section">' +
              '<div class="row" style="align-items:flex-start">' +
                '<div style="font-size:26px">' + UI.iconFor(it) + '</div>' +
                '<div style="flex:1;min-width:0">' +
                  '<h2 style="font-size:19px;line-height:1.35">' + U.esc(it.name) + '</h2>' +
                  '<div class="row small muted" style="margin-top:4px">' +
                    '<span>' + U.esc(Store.catName(it.categoryId)) + '</span><span>·</span>' +
                    '<span>' + U.esc(Store.locName(it.locationId)) + '</span><span>·</span>' +
                    '<span>' + U.esc(Store.channelName(it.channelId)) + '</span><span>·</span>' +
                    '<span>' + UI.itemStatusPill(it) + '</span>' +
                    (ex ? '<span class="pill ' + ex.cls + '">' + ex.text + '</span>' : '') +
                  '</div>' +
                  ((it.tags || []).length ? '<div class="row" style="margin-top:8px">' + it.tags.map(function (t) {
                    return '<span class="pill pill-pri">' + U.esc(Store.tagName(t)) + '</span>';
                  }).join('') + '</div>' : '') +
                '</div>' +
                '<div style="text-align:right">' +
                  '<div style="font-size:19px;font-weight:700" class="mono">¥' + U.money(currentTotal) + '</div>' +
                  '<div class="small muted">' + (qty > 1 ? qty + ' 件 × ¥' + U.money(unit) : '当前估值') + '</div>' +
                '</div>' +
              '</div>' +
            '</div>' +

            (imgs.length ? '<div class="card section"><div class="card-head"><h3>照片</h3><span class="sub">' + imgs.length + ' 张</span></div>' +
              '<div class="card-pad"><div class="gallery">' + imgs.map(function (im) {
                return '<div class="ph" data-img="' + Store.imageURL(im.id) + '"><img src="' + Store.imageURL(im.id) + '" alt=""></div>';
              }).join('') + '</div></div></div>' : '') +

            '<div class="card section">' +
              '<div class="card-head"><h3>基本信息</h3></div>' +
              '<div class="card-pad"><dl class="kv">' +
                '<dt>购买日期</dt><dd>' + U.fmtDate(it.purchaseDate) + '</dd>' +
                '<dt>开始使用</dt><dd>' + U.fmtDate(U.usageStart(it)) + (it.startUseDate ? '' : ' <span class="pill">同购买日期</span>') + '</dd>' +
                '<dt>到期时间</dt><dd>' + expireHtml + '</dd>' +
                '<dt>已使用</dt><dd>' +
                  (byUsage
                    ? '<b class="mono">' + usedCount + '</b> 次 ／ 预计 <b class="mono">' + totalCount + '</b> 次' +
                      (totalCount ? '（剩 ' + Math.max(0, totalCount - usedCount) + ' 次）' : '') +
                      (uDays ? ' <span class="muted">· 持有 ' + uDays + ' 天</span>' : '')
                    : (uDays ? '<b class="mono">' + uDays + '</b> 天（约 ' + (uDays / 30.44).toFixed(1) + ' 个月 / ' + (uDays / 365).toFixed(2) + ' 年）' +
                        (disposedAt ? ' <span class="pill">已冻结于处置日</span>' : frozenByExpire ? ' <span class="pill pill-warn">已冻结于到期日</span>' : '') : '<span class="muted">—</span>')) +
                '</dd>' +
                '<dt>' + costMeta.name + '</dt><dd class="mono" style="color:var(--pri);font-weight:600">' +
                  (costBasis ? '¥' + U.money(dailyCost) + ' / ' + costMeta.unit : '—') +
                  (costBasis && (income || maintCost || feeTotal) ? '<span class="small" style="display:block;font-weight:400;color:var(--tx-3);line-height:1.5">' +
                    (feeTotal ? '含费用 ' + (feeTotal < 0 ? '−¥' + U.money(Math.abs(feeTotal)) : '+¥' + U.money(feeTotal)) : '') +
                    (feeTotal && maintCost ? ' · ' : '') +
                    (maintCost ? '含维护 ¥' + U.money(maintCost) : '') +
                    ((feeTotal || maintCost) && income ? ' · ' : '') +
                    (income ? (netCost > 0 ? '已扣处置 ¥' + U.money(income) : '处置收入已覆盖总支出') : '') + '</span>' : '') +
                '</dd>' +
                '<dt>购买渠道</dt><dd>' + U.esc(Store.channelName(it.channelId)) + '</dd>' +
                '<dt>购买金额</dt><dd>¥' + U.money(purchase) + (qty > 1 ? '（单价 ¥' + U.money(U.num(it.price)) + ' × ' + qty + '）' : '') + '</dd>' +
                '<dt>保修到期</dt><dd>' + warrantyHtml + '</dd>' +
                '<dt>保险公司</dt><dd>' + U.esc(it.insurance && it.insurance.company || '—') + '</dd>' +
                '<dt>保单号</dt><dd>' + U.esc(it.insurance && it.insurance.policyNo || '—') + '</dd>' +
                '<dt>保险到期</dt><dd>' + insHtml + '</dd>' +
                '<dt>备注</dt><dd>' + (it.note ? U.esc(it.note).replace(/\n/g, '<br>') : '—') + '</dd>' +
                '<dt>创建时间</dt><dd class="muted">' + U.fmtDateTime(it.createdAt) + '</dd>' +
              '</dl></div>' +
            '</div>' +

            '<div class="card section">' +
              '<div class="card-head"><h3>记录</h3><span class="sub">借出 ' + loans.length + ' · 维护 ' + mts.length + ' · 处置 ' + dls.length + '</span></div>' +
              (function () {
                const items = [];
                loans.forEach(function (l) {
                  items.push('<div class="rec"><div class="rt">' + U.fmtDate(l.date) + '</div><div class="rc"><b>借出给 ' + U.esc(l.to || '—') + '</b>' +
                    '<div class="small muted">' + (l.returnedAt ? '已于 ' + U.fmtDate(l.returnedAt) + ' 归还' : '预计 ' + (l.due ? U.fmtDate(l.due) + ' 归还' : '未约定期限')) + (l.note ? ' · ' + U.esc(l.note) : '') + '</div></div>' +
                    (l.returnedAt ? '' : '<button class="mini-btn" data-return="' + l.id + '" title="标记归还">↩</button>') + '</div>');
                });
                mts.forEach(function (m) {
                  items.push('<div class="rec"><div class="rt">' + U.fmtDate(m.date) + '</div><div class="rc"><b>' + U.esc(m.type || '维护') + '</b>' +
                    '<div class="small muted">' + (U.num(m.cost) ? '费用 ¥' + U.money(m.cost) : '无费用') + (m.note ? ' · ' + U.esc(m.note) : '') + '</div></div></div>');
                });
                dls.forEach(function (d) {
                  items.push('<div class="rec"><div class="rt">' + U.fmtDate(d.date) + '</div><div class="rc"><b>' + U.esc(d.type || '出售') + (U.num(d.price) ? ' ¥' + U.money(d.price) : '') + '</b>' +
                    '<div class="small muted">' + (d.buyer ? '对方：' + U.esc(d.buyer) : '') + (d.note ? ' · ' + U.esc(d.note) : '') + '</div></div></div>');
                });
                return items.length ? '<div class="rec-list">' + items.join('') + '</div>' : '<div class="card-pad muted small">暂无记录，可通过右侧「更多」添加借出、维护、出售记录。</div>';
              })() +
            '</div>' +
          '</div>' +

          '<div>' +
            '<div class="card section"><div class="card-head"><h3>价值</h3></div><div class="card-pad">' +
              '<dl class="kv" style="grid-template-columns:84px 1fr">' +
                '<dt>商品原价</dt><dd class="mono">¥' + U.money(priceTotal) + (qty > 1 ? ' <span class="small muted">（¥' + U.money(U.num(it.price)) + ' × ' + qty + '）</span>' : '') + '</dd>' +
                (feeTotal ? '<dt>费用明细</dt><dd class="mono" style="color:' + (feeTotal < 0 ? 'var(--ok)' : 'var(--warn)') + '">' +
                  (feeTotal < 0 ? '−¥' + U.money(Math.abs(feeTotal)) : '+¥' + U.money(feeTotal)) + '</dd>' : '') +
                '<dt>购买金额</dt><dd class="mono" style="font-weight:600">¥' + U.money(purchase) + '</dd>' +
                '<dt>付款方式</dt><dd>' + (U.itemPayMode(it) === 'installment'
                  ? '分期 ' + U.itemInstMonths(it) + ' 个月 <span class="small muted">· 每月</span> <b class="mono">¥' + U.money(U.itemInstMonthly(it)) + '</b>'
                  : '全款') + '</dd>' +
                (income || maintCost ? '<dt>净成本</dt><dd class="mono" style="font-weight:600">¥' + U.money(netCost) +
                  ' <span class="small muted">' +
                  (maintCost ? '+ 维护 ¥' + U.money(maintCost) : '') +
                  (maintCost && income ? ' · ' : '') +
                  (income ? '− 处置 ¥' + U.money(income) : '') + '</span></dd>' : '') +
                '<dt>当前估值</dt><dd class="mono" style="font-weight:600;color:var(--pri)">¥' + U.money(currentTotal) + '</dd>' +
                '<dt>累计折旧</dt><dd class="mono" style="color:' + (dep > 0 ? 'var(--warn)' : 'var(--tx-2)') + '">¥' + U.money(dep) + '</dd>' +
                '<dt>估值方式</dt><dd>' + (it.valueMode === 'auto'
                  ? '线性折旧 ' + U.num(it.depRate) + '%/' + U.depUnitLabel(it) + '（已用 ' + U.usageUnits(it).toFixed(2) + ' ' + U.depUnitLabel(it) + '）'
                  : it.valueMode === 'usage'
                    ? '按使用次数 ' + usedCount + ' / ' + (totalCount || '—') + ' 次（按剩余次数折算）'
                    : it.valueMode === 'manual' ? '手动填写' : '按购买价') + '</dd>' +
                (maintCost ? '<dt>维护支出</dt><dd class="mono">¥' + U.money(maintCost) + '</dd>' : '') +
              '</dl>' +
              (feeRows.length ? '<div class="small muted" style="margin-top:10px">费用明细：' + feeRows.map(function (f) {
                const a = U.num(f.amount);
                return U.esc(f.name || '费用') + ' <b class="mono">' + (a < 0 ? '−¥' + U.money(Math.abs(a)) : '+¥' + U.money(a)) + '</b>';
              }).join(' · ') + '</div>' : '') +
              (dls.length ? '<div class="small muted" style="margin-top:6px">已处置收入 <b class="mono" style="color:var(--ok)">¥' + U.money(dls.reduce(function (s, d) { return s + U.num(d.price); }, 0)) + '</b></div>' : '') +
            '</div></div>' +

            '<div class="card section"><div class="card-head"><h3>快捷操作</h3></div><div class="card-pad" style="display:flex;flex-direction:column;gap:8px">' +
              (openLoan
                ? '<button class="btn btn-block" id="opReturn">↩ 标记已归还（' + U.esc(openLoan.to || '某人') + '）</button>'
                : '<button class="btn btn-block" id="opLoan">📤 借出登记</button>') +
              '<button class="btn btn-block" id="opMaint">🔧 添加维护记录</button>' +
              '<button class="btn btn-block" id="opDispose">💱 出售 / 处置</button>' +
              '<button class="btn btn-block" id="opStatus">🔁 修改状态</button>' +
              '<button class="btn btn-block btn-danger" id="opDel">移入回收站</button>' +
            '</div></div>' +
          '</div>' +
        '</div>';

      document.getElementById('dBack').addEventListener('click', function () { location.hash = '#/items'; });
      document.getElementById('dEdit').addEventListener('click', function () { self.openForm(id); });

      UI.$$('[data-img]', view).forEach(function (p) {
        p.addEventListener('click', function () { UI.zoom(p.dataset.img); });
      });

      UI.$$('[data-return]', view).forEach(function (b) {
        b.addEventListener('click', async function () {
          const loans2 = (Store.getItem(id).loans || []).map(function (l) {
            return l.id === b.dataset.return ? Object.assign({}, l, { returnedAt: U.todayISO() }) : l;
          });
          await Store.saveItem({ id: id, loans: loans2, status: 'inuse' });
          UI.toast('已标记归还', 'ok');
          self.renderDetail(id);
        });
      });

      const op = function (id2, fn) {
        const b = document.getElementById(id2);
        if (b) b.addEventListener('click', fn);
      };

      op('opReturn', async function () {
        const loans2 = (Store.getItem(id).loans || []).map(function (l) {
          return !l.returnedAt ? Object.assign({}, l, { returnedAt: U.todayISO() }) : l;
        });
        await Store.saveItem({ id: id, loans: loans2, status: 'inuse' });
        UI.toast('已归还入库', 'ok');
        self.renderDetail(id);
      });

      op('opLoan', function () {
        UI.modal({
          title: '借出登记',
          body: '<div class="form-grid">' +
            '<div class="field full"><label>借给谁 <span class="req">*</span></label><input type="text" id="lTo" placeholder="姓名 / 同事"></div>' +
            '<div class="field"><label>借出日期</label><input type="date" id="lDate" value="' + U.todayISO() + '"></div>' +
            '<div class="field"><label>预计归还</label><input type="date" id="lDue"></div>' +
            '<div class="field full"><label>备注</label><input type="text" id="lNote" placeholder="选填"></div></div>',
          footer: '<button class="btn" data-x>取消</button><button class="btn btn-primary" data-ok>保存</button>',
          onMount: function (api) {
            api.el.querySelector('[data-ok]').addEventListener('click', async function () {
              const to = api.el.querySelector('#lTo').value.trim();
              if (!to) return UI.toast('请填写借出对象', 'err');
              const rec = {
                id: U.uid('ln'), to: to,
                date: api.el.querySelector('#lDate').value,
                due: api.el.querySelector('#lDue').value,
                note: api.el.querySelector('#lNote').value.trim(), returnedAt: ''
              };
              const cur = Store.getItem(id);
              await Store.saveItem({ id: id, loans: (cur.loans || []).concat([rec]), status: 'loaned' });
              api.close(); UI.toast('已登记借出', 'ok'); self.renderDetail(id);
            });
          }
        });
      });

      op('opMaint', function () {
        UI.modal({
          title: '添加维护记录',
          body: '<div class="form-grid">' +
            '<div class="field"><label>类型</label><select id="mType"><option>维修</option><option>保养</option><option>清洁</option><option>更换配件</option><option>其他</option></select></div>' +
            '<div class="field"><label>日期</label><input type="date" id="mDate" value="' + U.todayISO() + '"></div>' +
            '<div class="field"><label>费用（元）</label><input type="number" id="mCost" step="0.01" min="0" placeholder="0.00"></div>' +
            '<div class="field"><label>备注</label><input type="text" id="mNote" placeholder="选填"></div></div>',
          footer: '<button class="btn" data-x>取消</button><button class="btn btn-primary" data-ok>保存</button>',
          onMount: function (api) {
            api.el.querySelector('[data-ok]').addEventListener('click', async function () {
              const rec = {
                id: U.uid('mt'), type: api.el.querySelector('#mType').value,
                date: api.el.querySelector('#mDate').value,
                cost: U.num(api.el.querySelector('#mCost').value),
                note: api.el.querySelector('#mNote').value.trim()
              };
              const cur = Store.getItem(id);
              await Store.saveItem({ id: id, maintenances: (cur.maintenances || []).concat([rec]) });
              api.close(); UI.toast('已添加维护记录', 'ok'); self.renderDetail(id);
            });
          }
        });
      });

      op('opDispose', function () { self.openDispose(id); });

      op('opStatus', function () {
        UI.modal({
          title: '修改状态',
          body: '<div class="tag-picker">' + Store.statusList.map(function (x) {
            return '<button class="tag-opt' + (Store.displayStatus(it) === x.key ? ' on' : '') + '" data-setst="' + x.key + '">' + U.esc(x.label) + '</button>';
          }).join('') + '</div>' +
            '<div class="hint">手动指定后，该物品到期也不会自动变成「已过期」。</div>',
          footer: '<button class="btn" data-x>关闭</button>',
          onMount: function (api) {
            UI.$$('[data-setst]', api.el).forEach(function (b) {
              b.addEventListener('click', async function () {
                await Store.saveItem({ id: id, status: b.dataset.setst, statusLocked: true });
                api.close(); UI.toast('状态已更新', 'ok'); self.renderDetail(id);
              });
            });
          }
        });
      });

      op('opDel', async function () {
        const ok = await UI.confirm('将「' + U.esc(it.name) + '」移入回收站？可随时恢复。', { danger: true, okText: '移入回收站' });
        if (!ok) return;
        await Store.softDelete(id);
        UI.toast('已移入回收站', 'ok');
        location.hash = '#/items';
      });

      op('dMore', function () {
        UI.modal({
          title: '更多操作',
          body: '<div style="display:flex;flex-direction:column;gap:8px">' +
            '<button class="btn btn-block" data-m="dup">复制为新物品</button>' +
            '<button class="btn btn-block" data-m="warranty">设置保修截止日</button>' +
            '<button class="btn btn-block" data-m="export">导出该物品 JSON</button>' +
          '</div>',
          footer: '<button class="btn" data-x>关闭</button>',
          onMount: function (api) {
            UI.$$('[data-m]', api.el).forEach(function (b) {
              b.addEventListener('click', async function () {
                const m = b.dataset.m;
                api.close();
                if (m === 'dup') {
                  const cp = Object.assign({}, it);
                  delete cp.id; delete cp.loans; delete cp.maintenances; delete cp.disposals; delete cp.createdAt; delete cp.updatedAt;
                  cp.name = it.name + '（副本）';
                  self.openForm(null, cp);
                } else if (m === 'warranty') {
                  const v = await UI.promptText({ title: '保修截止日', label: '格式 YYYY-MM-DD', value: it.warrantyEnd || '' });
                  if (v === null) return;
                  await Store.saveItem({ id: id, warrantyEnd: v });
                  UI.toast('已保存', 'ok'); self.renderDetail(id);
                } else if (m === 'export') {
                  const single = { app: 'assetbox', version: 1, data: { items: [it], categories: Store.categories, locations: Store.locations, tags: Store.tags } };
                  U.download('item-' + (it.name || 'export') + '.json', JSON.stringify(single, null, 2), 'application/json');
                }
              });
            });
          }
        });
      });

      if (g.App) g.App.setTitle(it.name);
    }
  };
})(window);
