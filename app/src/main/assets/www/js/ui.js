/* ===== UI 组件 ===== */
(function (g) {
  'use strict';

  const UI = {};

  UI.$ = function (sel, root) { return (root || document).querySelector(sel); };
  UI.$$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  UI.toast = function (msg, type) {
    const root = document.getElementById('toastRoot');
    const el = document.createElement('div');
    el.className = 'toast' + (type === 'err' ? ' err' : type === 'ok' ? ' ok' : '');
    el.textContent = msg;
    root.appendChild(el);
    setTimeout(function () {
      el.style.transition = 'opacity .25s, transform .25s';
      el.style.opacity = '0';
      el.style.transform = 'translateY(8px)';
      setTimeout(function () { el.remove(); }, 260);
    }, 2200);
  };

  let modalStack = [];
  let layerSeq = 0;
  let suppressPop = 0;

  /* 弹窗接入浏览器历史：
     每打开一层压一条同 URL 的记录，手机侧滑返回 / 返回键先关弹窗，而不是直接退页面。
     关闭时把这条记录弹掉，保证历史栈始终干净。 */
  function pushLayer(token) {
    try { history.pushState({ __djLayer: token }, '', location.href); } catch (e) { /* file:// 下不可用 */ }
  }
  function dropLayer(token) {
    if (history.state && history.state.__djLayer === token) {
      suppressPop += 1;
      try { history.back(); } catch (e) { suppressPop -= 1; }
    }
  }

  window.addEventListener('popstate', function () {
    if (suppressPop > 0) { suppressPop -= 1; return; }
    const top = modalStack[modalStack.length - 1];
    if (top && top.__close) top.__close(true);
  });

  /* 关掉最上层弹窗（供原生返回键调用），返回是否消费了这次返回 */
  UI.closeTop = function () {
    const top = modalStack[modalStack.length - 1];
    if (!top || !top.__close) return false;
    top.__close(false);
    return true;
  };

  UI.hasModal = function () { return modalStack.length > 0; };

  UI.modal = function (opts) {
    const mask = document.createElement('div');
    mask.className = 'modal-mask';
    mask.innerHTML =
      '<div class="modal' + (opts.wide ? ' wide' : '') + '" role="dialog">' +
        '<div class="modal-head"><h3>' + U.esc(opts.title || '') + '</h3><button class="icon-btn" data-x aria-label="关闭">✕</button></div>' +
        '<div class="modal-body">' + (opts.body || '') + '</div>' +
        (opts.footer === null ? '' : '<div class="modal-foot">' + (opts.footer || '<button class="btn" data-x>关闭</button>') + '</div>') +
      '</div>';
    document.getElementById('modalRoot').appendChild(mask);

    const token = 'L' + (++layerSeq);
    const close = function (fromPop) {
      if (mask.__closed) return;
      mask.__closed = true;
      const i = modalStack.indexOf(mask);
      if (i >= 0) modalStack.splice(i, 1);
      mask.remove();
      if (!fromPop) dropLayer(token);
      if (opts.onClose) opts.onClose();
    };
    mask.__close = close;
    mask.addEventListener('click', function (e) {
      if (e.target === mask) return close();
      if (e.target.closest('[data-x]')) close();
    });
    modalStack.push(mask);
    pushLayer(token);
    const api = { el: mask, body: mask.querySelector('.modal-body'), foot: mask.querySelector('.modal-foot'), close: function () { close(false); } };
    if (opts.onMount) opts.onMount(api);
    return api;
  };

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && modalStack.length) UI.closeTop();
  });

  UI.confirm = function (msg, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      let done = false;
      const m = UI.modal({
        title: opts.title || '确认操作',
        body: '<p style="margin:4px 0 2px;line-height:1.7">' + msg + '</p>',
        footer: '<button class="btn" data-x>取消</button><button class="btn ' + (opts.danger ? 'btn-danger' : 'btn-primary') + '" data-ok>' + U.esc(opts.okText || '确定') + '</button>',
        onClose: function () { if (!done) resolve(false); },
        onMount: function (api) {
          api.el.querySelector('[data-ok]').addEventListener('click', function () {
            done = true; resolve(true); api.close();
          });
        }
      });
      return m;
    });
  };

  UI.promptText = function (opts) {
    return new Promise(function (resolve) {
      let done = false;
      UI.modal({
        title: opts.title || '输入',
        body: '<div class="field"><label>' + U.esc(opts.label || '') + '</label><input type="text" id="__pt" value="' + U.esc(opts.value || '') + '" placeholder="' + U.esc(opts.placeholder || '') + '"></div>',
        footer: '<button class="btn" data-x>取消</button><button class="btn btn-primary" data-ok>确定</button>',
        onClose: function () { if (!done) resolve(null); },
        onMount: function (api) {
          const input = api.el.querySelector('#__pt');
          setTimeout(function () { input.focus(); input.select(); }, 40);
          const ok = function () {
            const v = input.value.trim();
            if (!v) { input.focus(); return; }
            done = true; resolve(v); api.close();
          };
          api.el.querySelector('[data-ok]').addEventListener('click', ok);
          input.addEventListener('keydown', function (e) { if (e.key === 'Enter') ok(); });
        }
      });
    });
  };

  UI.zoom = function (src) {
    if (!src) return;
    UI.modal({
      title: '查看图片',
      body: '<img src="' + src + '" style="width:100%;border-radius:12px;display:block">',
      footer: '<button class="btn" data-x>关闭</button>'
    });
  };

  // 树形下拉选项
  UI.treeOptions = function (list, selectedId, opts) {
    opts = opts || {};
    const self = this;
    const out = [];
    const walk = function (parentId, depth) {
      Store.childrenOf(list, parentId).forEach(function (n) {
        if (opts.excludeIds && opts.excludeIds.indexOf(n.id) >= 0) return;
        const pad = depth ? new Array(depth + 1).join('　') + '└ ' : '';
        out.push('<option value="' + n.id + '"' + (n.id === selectedId ? ' selected' : '') + '>' + U.esc(pad + n.name) + '</option>');
        walk(n.id, depth + 1);
      });
    };
    walk('', 0);
    if (!out.length) return '<option value="">（暂无，请先在「分类/位置」中创建）</option>';
    return (opts.emptyFirst === false ? '' : '<option value="">' + U.esc(opts.emptyLabel || '未指定') + '</option>') + out.join('');
  };

  // 分类 emoji（内置图标库，可在「分类」里手动指定）
  const ICON_MAP = [
    [/空调|冷气|制冷/i, '❄️'],
    [/冰箱|冷柜/i, '🧊'],
    [/洗衣|烘干/i, '🌀'],
    [/电视|投影|显示器/i, '📺'],
    [/热水器|淋浴|浴缸/i, '🚿'],
    [/平板|ipad/i, '📟'],
    [/手机|iphone|安卓机/i, '📱'],
    [/耳机|耳麦/i, '🎧'],
    [/相机|镜头|微单|单反/i, '📷'],
    [/电子|数码|电脑|家电/i, '💻'],
    [/家具|桌椅|床|沙发/i, '🛋️'],
    [/衣|鞋|包|服饰/i, '👕'],
    [/工具|五金|电动/i, '🔧'],
    [/收藏|艺术|手办|字画|邮票|币/i, '🏺'],
    [/书|文具/i, '📚'],
    [/厨房|餐具|锅/i, '🍳'],
    [/运动|健身|户外|露营/i, '🏀'],
    [/车|骑行|摩托/i, '🚲'],
    [/乐器|音乐/i, '🎸']
  ];

  // 内置图标库（按品类分组，覆盖常见固定资产）
  UI.ICON_LIB = [
    { t: '常用', icons: ['📦', '🏷️', '⭐', '❤️', '🔥', '✨', '🎁', '🧾', '📌', '🔖', '🛡️', '♻️'] },

    { t: '家电 · 大家电', icons: ['❄️', '🧊', '🌀', '📺', '🚿', '🔥', '🌡️', '🪭', '💨', '♨️', '🛁', '🚽'] },
    { t: '家电 · 小家电', icons: ['🍚', '🍞', '🧼', '🍳', '☕', '🫖', '🥤', '🧴', '💧', '🌫️', '🧹', '🪥', '💨', '🕯️'] },

    { t: '数码 · 主机设备', icons: ['📱', '📟', '💻', '🖥️', '⌨️', '🖱️', '🖨️', '🖲️', '🎮', '🕹️', '💾', '📀', '💽', '🔌', '🔋', '📡'] },
    { t: '数码 · 影音', icons: ['🎧', '🎙️', '🔊', '📷', '📹', '🎥', '📺', '📻', '🎬', '💿', '🎚️', '📢'] },
    { t: '数码 · 穿戴/配件', icons: ['⌚', '🕶️', '💍', '🎒', '🔑', '🖊️', '🧭', '🪫', '🔗', '📶'] },

    { t: '家居', icons: ['🛋️', '🛏️', '🪑', '🚪', '🪟', '💡', '🖼️', '🪞', '🧺', '🧻', '🪣', '🧯', '🕰️', '🗄️', '🪴'] },
    { t: '服饰', icons: ['👕', '👖', '👗', '👟', '👞', '🥾', '🧥', '🧢', '🧦', '👔', '🧤', '👜', '🎒', '💍', '🕶️', '⌚'] },
    { t: '厨房', icons: ['🍳', '🍽️', '🥄', '🍴', '🔪', '🥘', '🍲', '🍶', '🧂', '🫖', '🍵', '☕', '🍱', '🧊', '🥤'] },
    { t: '工具', icons: ['🔧', '🔨', '🪛', '🧰', '🔩', '⚙️', '🪚', '🧲', '🪜', '📏', '🔦', '🪝', '🧷', '🔗'] },
    { t: '收藏', icons: ['🏺', '🏆', '🎨', '📜', '🪙', '🎫', '🗿', '💎', '🧸', '🪆', '🎭', '🖋️', '📿', '🔮'] },
    { t: '运动', icons: ['🏀', '⚽', '🎾', '🏓', '🏸', '🚴', '🏕️', '🎣', '🥊', '⛷️', '🏊', '🧗', '🏋️', '🛹', '⛳', '🎿'] },
    { t: '出行 · 车辆', icons: ['🚗', '🚲', '🛵', '🏍️', '🚙', '🚐', '🛴', '🚇', '✈️', '🛞', '🅿️', '⛽'] },
    { t: '出行 · 装备', icons: ['🧳', '🎒', '🗺️', '⛺', '🎫', '🪪', '🌂', '🥾'] },
    { t: '学习', icons: ['📚', '📖', '✏️', '🗒️', '🖊️', '📐', '🎓', '📅', '🗂️', '🧮', '📎', '📏'] },
    { t: '乐器', icons: ['🎸', '🎹', '🎻', '🥁', '🎺', '🎤', '🎵', '🪕', '🪗', '🎷', '🔔'] },
    { t: '宠物植物', icons: ['🐱', '🐶', '🐟', '🐦', '🐹', '🐰', '🌱', '🪴', '🌸', '🌵', '🍀', '🌻', '🪴'] },

    { t: '保险卡证', icons: ['🛡️', '📄', '🪪', '💳', '🧾', '📑', '🔐', '📮'] },
    { t: '其他', icons: ['📦', '🗃️', '🔖', '⭐', '❓', '🎁', '🧩', '🪄'] }
  ];

  UI.iconFor = function (item) {
    if (!item) return '📦';
    const custom = Store.catIcon(item.categoryId);
    if (custom) return custom;
    const name = Store.catName(item.categoryId) + ' ' + (item.name || '');
    for (let i = 0; i < ICON_MAP.length; i++) if (ICON_MAP[i][0].test(name)) return ICON_MAP[i][1];
    return '📦';
  };

  /* 图标选择器：返回 Promise
     → emoji 字符串表示选中；'' 表示清除；null 表示取消 */
  UI.pickIcon = function (current, title) {
    return new Promise(function (resolve) {
      let done = false;
      let picked = current || '';
      const groups = UI.ICON_LIB.map(function (gr) {
        return '<div class="icon-grp">' +
          '<div class="icon-grp-t">' + U.esc(gr.t) + '</div>' +
          '<div class="icon-grid">' + gr.icons.map(function (e) {
            return '<button type="button" class="icon-opt" data-emoji="' + e + '">' + e + '</button>';
          }).join('') + '</div>' +
        '</div>';
      }).join('');

      UI.modal({
        title: title || '选择图标',
        wide: true,
        body: '<div class="icon-lib" id="__iconLib">' + groups + '</div>' +
          '<div class="hint" style="margin-top:10px">点击图标选中；子分类未单独设置时沿用父分类图标</div>',
        footer: '<button class="btn" data-clear>清除图标</button>' +
          '<button class="btn" data-x>取消</button>' +
          '<button class="btn btn-primary" data-ok>确定</button>',
        onClose: function () { if (!done) resolve(null); },
        onMount: function (api) {
          const mark = function () {
            UI.$$('.icon-opt', api.el).forEach(function (b) {
              b.classList.toggle('on', b.dataset.emoji === picked);
            });
            const cur = api.el.querySelector('.icon-opt.on');
            if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest' });
          };
          mark();
          api.el.querySelector('#__iconLib').addEventListener('click', function (e) {
            const b = e.target.closest('.icon-opt');
            if (!b) return;
            picked = b.dataset.emoji;
            mark();
          });
          api.el.querySelector('[data-clear]').addEventListener('click', function () {
            picked = ''; mark();
          });
          api.el.querySelector('[data-ok]').addEventListener('click', function () {
            done = true; resolve(picked); api.close();
          });
        }
      });
    });
  };

  UI.statusPill = function (status) {
    const s = Store.STATUS[status] || { label: '未知状态', cls: '' };
    return '<span class="pill ' + (s.cls || '') + '">' + U.esc(s.label) + '</span>';
  };

  // 传入物品对象，自动处理「到期 → 已过期」
  UI.itemStatusPill = function (item) {
    return UI.statusPill(Store.displayStatus(item));
  };

  UI.empty = function (icon, title, sub, actionHtml) {
    return '<div class="empty"><div class="big">' + (icon || '📦') + '</div>' +
      '<div style="font-weight:600;color:var(--tx)">' + U.esc(title || '还没有内容') + '</div>' +
      (sub ? '<div class="small" style="margin-top:4px">' + U.esc(sub) + '</div>' : '') +
      (actionHtml ? '<div style="margin-top:16px">' + actionHtml + '</div>' : '') + '</div>';
  };

  UI.readableSize = function (n) {
    if (!n) return '0 B';
    const u = ['B', 'KB', 'MB', 'GB'];
    let i = 0, v = n;
    while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
    return v.toFixed(v >= 10 || i === 0 ? 0 : 1) + ' ' + u[i];
  };

  g.UI = UI;
})(window);
