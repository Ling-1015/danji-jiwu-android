/* ===== 心愿（Wishlist） ===== */
(function (g) {
  'use strict';

  const Views = g.Views = g.Views || {};

  // 类别配色 / 图标，自定义类别按名称散列取色
  const CAT_STYLE = {
    '数码': { c: '#6C8CFF', e: '💻' },
    '旅行': { c: '#2FC4A8', e: '✈️' },
    '家居': { c: '#F5A65B', e: '🛋️' },
    '礼物': { c: '#F0688C', e: '🎁' },
    '体验': { c: '#8B5CF6', e: '🎢' },
    '其他': { c: '#8A93A3', e: '✨' }
  };
  const PALETTE = ['#6C8CFF', '#2FC4A8', '#F5A65B', '#F0688C', '#8B5CF6', '#1FA8C0', '#8FC63F', '#F5A524'];

  function catStyle(name) {
    if (CAT_STYLE[name]) return CAT_STYLE[name];
    let h = 0;
    for (let i = 0; i < String(name || '').length; i++) h = (h * 31 + String(name).charCodeAt(i)) >>> 0;
    return { c: PALETTE[h % PALETTE.length], e: '💝' };
  }

  function safeUrl(u) {
    const s = String(u || '').trim();
    return /^https?:\/\//i.test(s) ? s : '';
  }

  function dayText(iso) {
    const d = U.daysFromToday(iso);
    if (d === null) return '';
    if (d < 0) return '已过期 ' + Math.abs(d) + ' 天';
    if (d === 0) return '就是今天';
    return '还剩 ' + d + ' 天';
  }

  const state = { filter: 'active' };

  Views.wish = {
    render: function () {
      const self = this;
      const view = document.getElementById('view');
      const st = Store.wishStats();
      const all = Store.sortWishes();
      const shown = all.filter(function (w) {
        if (state.filter === 'done') return w.status === 'done';
        if (state.filter === 'all') return w.status !== 'dropped';
        return w.status === 'active';
      });
      const pct = st.target > 0 ? Math.min(100, Math.round(st.saved / st.target * 100)) : 0;

      const tabs = [
        { k: 'active', t: '进行中', n: st.active },
        { k: 'done', t: '已达成', n: st.done },
        { k: 'all', t: '全部', n: st.total }
      ].map(function (x) {
        return '<button data-tab="' + x.k + '" class="' + (state.filter === x.k ? 'on' : '') + '">' + x.t +
          '<span class="tab-n">' + x.n + '</span></button>';
      }).join('');

      const cards = shown.map(function (w) {
        const cs = catStyle(w.category);
        const p = Math.round(Store.wishProgress(w) * 100);
        const imgs = Store.imagesOf(w.id);
        const pic = imgs.length ? '<img src="' + Store.imageURL(imgs[0].id) + '" alt="">'
          : '<span class="wc-emoji">' + cs.e + '</span>';
        const done = w.status === 'done';
        const left = Math.max(0, U.num(w.target) - U.num(w.saved));
        const dt = dayText(w.wantDate);
        const link = safeUrl(w.link);
        return '<div class="wish-card' + (done ? ' done' : '') + '" data-card="' + w.id + '">' +
          '<div class="wc-pic" style="background:linear-gradient(150deg,' + U.mixHex(cs.c, '#ffffff', 0.42) + ',' + U.mixHex(cs.c, '#ffffff', 0.05) + ')">' +
            pic +
            (done ? '<span class="wc-badge">已达成</span>' : '') +
          '</div>' +
          '<div class="wc-body">' +
            '<div class="wc-title"><b>' + U.esc(w.name) + '</b>' +
              '<span class="pill" style="background:' + U.hexA(cs.c, .14) + ';color:' + cs.c + '">' + U.esc(w.category || '其他') + '</span></div>' +
            '<div class="wc-bar"><div class="progress"><i style="width:' + p + '%;background:' + cs.c + '"></i></div><span class="mono">' + p + '%</span></div>' +
            '<div class="wc-money"><b class="mono">¥' + U.money(U.num(w.saved)) + '</b><span class="mono muted">/ ¥' + U.money(U.num(w.target)) + '</span></div>' +
            '<div class="wc-meta">' +
              (left > 0 ? '还差 ¥' + U.money(left) : '已攒够') +
              (dt ? ' · ' + U.fmtDate(w.wantDate) + '（' + dt + '）' : '') +
            '</div>' +
            (link ? '<a class="wc-link" href="' + U.esc(link) + '" target="_blank" rel="noopener noreferrer" data-stop>🔗 商品链接</a>' : '') +
            (w.reason ? '<div class="wc-reason">“' + U.esc(w.reason) + '”</div>' : '') +
            '<div class="wc-acts">' +
              (done ? '' : '<button class="btn btn-sm btn-primary" data-add="' + w.id + '">+ 攒钱</button>') +
              '<button class="btn btn-sm" data-edit="' + w.id + '">编辑</button>' +
              '<button class="btn btn-sm btn-ghost" data-del="' + w.id + '">删除</button>' +
            '</div>' +
          '</div>' +
        '</div>';
      }).join('');

      view.innerHTML =
        '<div class="hero wish-hero">' +
          '<div class="hero-label">心愿储蓄进度</div>' +
          '<div class="hero-value">¥' + U.money(st.saved) + ' <small>/ ¥' + U.money(st.target) + '</small></div>' +
          '<div class="hero-meta">' +
            '<div>进行中<b>' + st.active + ' 个</b></div>' +
            '<div>已达成<b>' + st.done + ' 个</b></div>' +
            '<div>还差<b>¥' + U.moneyBrief(st.remaining) + '</b></div>' +
          '</div>' +
          '<div class="wish-hero-bar"><i style="width:' + pct + '%"></i></div>' +
        '</div>' +

        '<div class="toolbar section" style="margin-top:14px">' +
          '<div class="seg wish-tabs" id="wishTabs">' + tabs + '</div>' +
          '<button class="btn btn-primary btn-sm" id="wishAdd">+ 新增心愿</button>' +
        '</div>' +

        (shown.length
          ? '<div class="wish-grid">' + cards + '</div>'
          : '<div class="card">' + UI.empty('💝', state.filter === 'done' ? '还没有达成的心愿' : '还没有心愿',
              '把想买的东西记下来，一点点攒钱、慢慢靠近', '') + '</div>');

      /* ---- 事件 ---- */
      UI.$$('#wishTabs button').forEach(function (b) {
        b.addEventListener('click', function () {
          state.filter = b.dataset.tab;
          self.render();
        });
      });

      document.getElementById('wishAdd').addEventListener('click', function () { self.openForm(); });

      UI.$$('[data-add]').forEach(function (b) {
        b.addEventListener('click', function (e) {
          e.stopPropagation();
          self.quickAdd(b.dataset.add);
        });
      });
      UI.$$('[data-edit]').forEach(function (b) {
        b.addEventListener('click', function (e) { e.stopPropagation(); self.openForm(b.dataset.edit); });
      });
      UI.$$('[data-del]').forEach(function (b) {
        b.addEventListener('click', async function (e) {
          e.stopPropagation();
          const w = Store.getWish(b.dataset.del);
          const ok = await UI.confirm('删除心愿「' + U.esc(w ? w.name : '') + '」？此操作不可恢复。', { danger: true, okText: '删除' });
          if (!ok) return;
          await Store.deleteWish(b.dataset.del);
          UI.toast('已删除', 'ok');
          self.render();
        });
      });
      UI.$$('[data-card]').forEach(function (c) {
        c.addEventListener('click', function (e) {
          if (e.target.closest('[data-stop]') || e.target.closest('button') || e.target.closest('a')) return;
          self.openForm(c.dataset.card);
        });
      });
    },

    /* 快速攒一笔 */
    quickAdd: async function (id) {
      const self = this;
      const w = Store.getWish(id);
      if (!w) return;
      const left = Math.max(0, U.num(w.target) - U.num(w.saved));
      const v = await UI.promptText({
        title: '给「' + w.name + '」攒一笔',
        label: '本次金额（元）' + (left > 0 ? '，还差 ¥' + U.money(left) : ''),
        placeholder: '0.00',
        value: ''
      });
      if (v === null || v === '') return;
      const amount = U.num(v);
      if (!amount) return UI.toast('请输入有效金额', 'err');
      const rec = await Store.saveWish({ id: id, saved: U.num(w.saved) + amount });
      if (rec.status === 'done') UI.toast('🎉 心愿达成：' + rec.name, 'ok');
      else UI.toast('已攒 ¥' + U.money(amount) + '，还差 ¥' + U.money(Math.max(0, rec.target - rec.saved)), 'ok');
      self.render();
      if (g.App) g.App.refreshChrome();
    },

    /* 新增 / 编辑表单 */
    openForm: function (wishId, preset) {
      const self = this;
      const isNew = !wishId;
      const w = isNew
        ? Object.assign({ name: '', target: '', saved: '', category: '其他', wantDate: '', link: '', reason: '' }, preset || {})
        : Object.assign({}, Store.getWish(wishId));
      if (!isNew && !w.id) { UI.toast('心愿不存在', 'err'); return; }

      const imgs = isNew ? [] : Store.imagesOf(w.id);
      const catList = Store.wishCats();
      let pendingFile = null;
      let removeImgId = '';

      const catOpts = catList.map(function (c) {
        return '<option value="' + U.esc(c) + '"' + (c === w.category ? ' selected' : '') + '>' + U.esc(c) + '</option>';
      }).join('');

      const picHtml = imgs.length
        ? '<img src="' + Store.imageURL(imgs[0].id) + '" alt="">'
        : '<div class="wu-ph"><span>📷</span><small>添放心愿图片</small></div>';

      const body =
        '<div class="form-grid">' +
          '<div class="field full"><label>心愿图片</label>' +
            '<div class="wish-picker" id="wPick">' + picHtml + '</div>' +
            '<div class="hint">支持保留原图；点一下可更换或清除</div>' +
            '<input type="file" id="wFile" accept="image/*" hidden>' +
          '</div>' +

          '<div class="field full"><label>心愿名称 <span class="req">*</span></label>' +
            '<input type="text" id="wName" value="' + U.esc(w.name) + '" placeholder="想买什么？" autocomplete="off"></div>' +

          '<div class="field"><label>目标金额（元）</label>' +
            '<input type="number" id="wTarget" min="0" step="0.01" value="' + (w.target === '' ? '' : U.num(w.target)) + '" placeholder="0.00"></div>' +

          '<div class="field"><label>已经攒了（元）</label>' +
            '<input type="number" id="wSaved" min="0" step="0.01" value="' + (w.saved === '' ? '' : U.num(w.saved)) + '" placeholder="0.00"></div>' +

          '<div class="field"><label>类别</label><div class="inline-inputs">' +
            '<select id="wCat">' + catOpts + '</select>' +
            '<button class="mini-btn" id="wNewCat" title="新建类别">＋</button></div></div>' +

          '<div class="field"><label>心愿日期</label><input type="date" id="wDate" value="' + U.esc(w.wantDate || '') + '"></div>' +

          '<div class="field full"><label>购买链接</label>' +
            '<div class="link-input">' +
              '<span class="li-icon">🔗</span>' +
              '<input type="url" id="wLink" value="' + U.esc(w.link || '') + '" placeholder="https://…  粘贴商品链接（选填）" autocomplete="off" spellcheck="false" inputmode="url">' +
              '<button type="button" class="li-act" id="wLinkClr" title="清空" aria-label="清空">✕</button>' +
              '<button type="button" class="li-act go" id="wLinkOpen" title="打开链接" aria-label="打开链接">↗</button>' +
            '</div>' +
            '<div class="hint" id="wLinkHint">支持淘宝 / 京东 / 拼多多等商品页链接，保存后心愿卡上可直接点开</div></div>' +

          '<div class="field full"><label>想买的理由</label>' +
            '<textarea id="wReason" rows="3" placeholder="填填…记录想买的理由">' + U.esc(w.reason || '') + '</textarea></div>' +
        '</div>';

      const api = UI.modal({
        title: isNew ? '新增心愿' : '编辑心愿',
        wide: true,
        body: body,
        footer: '<button class="btn" data-x>取消</button>' +
          '<button class="btn btn-primary" data-save>' + (isNew ? '保存' : '保存修改') + '</button>',
        onMount: function (api) {
          const q = function (id) { return document.getElementById(id); };

          q('wPick').addEventListener('click', function () { q('wFile').click(); });
          q('wFile').addEventListener('change', function (e) {
            const f = (e.target.files || [])[0];
            if (!f) return;
            pendingFile = f;
            removeImgId = '';
            q('wPick').innerHTML = '<img src="' + URL.createObjectURL(f) + '" alt="">' +
              '<span class="wu-clr" id="wClr">✕</span>';
            const clr = q('wClr');
            if (clr) clr.addEventListener('click', function (ev) {
              ev.stopPropagation();
              pendingFile = null;
              q('wPick').innerHTML = '<div class="wu-ph"><span>📷</span><small>添放心愿图片</small></div>';
            });
            e.target.value = '';
          });

          q('wNewCat').addEventListener('click', async function () {
            const name = await UI.promptText({ title: '新建心愿类别', label: '名称', placeholder: '如：乐器 / 宠物' });
            if (!name) return;
            const list = await Store.addWishCat(name.trim());
            q('wCat').innerHTML = list.map(function (c) {
              return '<option value="' + U.esc(c) + '"' + (c === name.trim() ? ' selected' : '') + '>' + U.esc(c) + '</option>';
            }).join('');
            UI.toast('已新建类别', 'ok');
          });

          /* 购买链接：格式即时校验 + 清空 / 直接打开 */
          const linkEl = q('wLink');
          const hintEl = q('wLinkHint');
          const linkOK = function (v) { return /^https?:\/\//i.test(v); };
          const syncLink = function () {
            const v = linkEl.value.trim();
            const go = q('wLinkOpen');
            go.classList.toggle('off', !v);
            q('wLinkClr').classList.toggle('off', !v);
            if (!v) {
              hintEl.className = 'hint';
              hintEl.textContent = '支持淘宝 / 京东 / 拼多多等商品页链接，保存后心愿卡上可直接点开';
            } else if (linkOK(v)) {
              hintEl.className = 'hint ok';
              hintEl.textContent = '链接格式正确 · 保存后可在心愿卡上一键打开';
            } else {
              hintEl.className = 'hint warn';
              hintEl.textContent = '建议以 http:// 或 https:// 开头，否则保存后无法直接打开';
            }
          };
          linkEl.addEventListener('input', syncLink);
          syncLink();
          q('wLinkClr').addEventListener('click', function () {
            linkEl.value = ''; syncLink(); linkEl.focus();
          });
          q('wLinkOpen').addEventListener('click', function () {
            const v = linkEl.value.trim();
            if (!v) return;
            if (!linkOK(v)) { linkEl.focus(); return UI.toast('链接需要以 http:// 或 https:// 开头', 'err'); }
            try { g.open(v, '_blank', 'noopener'); } catch (e) { location.href = v; }
          });

          if (imgs.length) {
            const pic = q('wPick');
            pic.addEventListener('contextmenu', function (e) {
              e.preventDefault();
              removeImgId = imgs[0].id;
              pendingFile = null;
              pic.innerHTML = '<div class="wu-ph"><span>🗑</span><small>保存后删除这张图</small></div>';
            });
          }

          api.el.querySelector('[data-save]').addEventListener('click', async function () {
            const name = q('wName').value.trim();
            if (!name) { q('wName').focus(); return UI.toast('请填写心愿名称', 'err'); }
            const targetRaw = q('wTarget').value;
            const target = targetRaw === '' ? 0 : U.num(targetRaw);
            if (target <= 0) { q('wTarget').focus(); return UI.toast('目标金额要大于 0', 'err'); }
            let savedRaw = q('wSaved').value;
            const saved = savedRaw === '' ? 0 : U.num(savedRaw);

            const payload = {
              id: wishId || U.uid('w'),
              name: name,
              target: target,
              saved: saved,
              category: q('wCat').value,
              wantDate: q('wDate').value,
              link: q('wLink').value.trim(),
              reason: q('wReason').value.trim()
            };
            const rec = await Store.saveWish(payload);

            if (removeImgId) { await Store.removeImage(removeImgId); removeImgId = ''; }
            if (pendingFile) {
              const old = Store.imagesOf(rec.id);
              for (const o of old) await Store.removeImage(o.id);
              await Store.addImages(rec.id, [pendingFile], 'wish');
              pendingFile = null;
            }

            UI.toast(isNew ? '已记录心愿：' + rec.name : '已保存', 'ok');
            api.close();
            if (rec.status === 'done') UI.toast('🎉 心愿达成：' + rec.name, 'ok');
            if (g.App) {
              g.App.refreshChrome();
              if (!/^#\/wish/.test(location.hash)) g.App.go('#/wish');
              else self.render();
            } else self.render();
          });
        }
      });
      return api;
    }
  };
})(window);
