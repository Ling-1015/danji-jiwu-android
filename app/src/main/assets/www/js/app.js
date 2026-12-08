/* ===== 应用入口 / 路由 ===== */
(function (g) {
  'use strict';

  const NAV = [
    { key: 'dashboard', icon: '📊', label: '概览', hash: '#/dashboard' },
    { key: 'items', icon: '📦', label: '物品', hash: '#/items' },
    { key: 'wish', icon: '💝', label: '心愿', hash: '#/wish' },
    { key: 'manage', icon: '🏷️', label: '分类位置', hash: '#/manage' },
    { key: 'stocktake', icon: '📋', label: '盘点', hash: '#/stocktake' },
    { key: 'stats', icon: '📈', label: '统计', hash: '#/stats' },
    { key: 'recycle', icon: '🗑️', label: '回收站', hash: '#/recycle' },
    { key: 'settings', icon: '⚙️', label: '设置', hash: '#/settings' }
  ];
  const MOBILE_NAV = ['dashboard', 'items', 'wish', 'stats', 'settings'];

  const App = g.App = {};
  let currentKey = '';

  App.setTitle = function (t) {
    document.getElementById('pageTitle').textContent = t || '资产概览';
  };

  /* 系统深色：WebView 里的 prefers-color-scheme 不一定跟随宿主（ToApp 壳、鸿蒙壳都是这样），
     所以先问原生桥要真实值，拿不到再退回 CSS 媒体查询。 */
  function systemDark() {
    if (g.__djSystemDark != null) return !!g.__djSystemDark;
    if (g.AndroidBridge && typeof g.AndroidBridge.systemDark === 'function') {
      try { return !!g.AndroidBridge.systemDark(); } catch (e) { /* 落到媒体查询 */ }
    }
    return !!(g.matchMedia && g.matchMedia('(prefers-color-scheme: dark)').matches);
  }
  App.systemDark = systemDark;

  /* 原生把状态栏 / 导航栏高度带进来（沉浸式下做安全区）。
     WebView 的 env(safe-area-inset-*) 在部分安卓机型恒为 0，所以两条都用。 */
  App.applyInsets = function (top, bottom) {
    const r = document.documentElement;
    // 原生有些壳会把「物理像素」直接塞进来（安卓早期版本就踩过：3x 屏 24dp 传成 72），
    // 而 CSS 的 --sat 是 dp。状态栏再高也不会超过 80dp，超过就按屏幕倍率折回来。
    const dpr = g.devicePixelRatio || 1;
    function norm(v) {
      let n = Math.max(0, Number(v) || 0);
      if (n > 80 && dpr > 1) n = n / dpr;
      return Math.round(n);
    }
    const t = norm(top);
    const b = norm(bottom);
    r.style.setProperty('--sat', t + 'px');
    r.style.setProperty('--sab', b + 'px');
    // 有真实高度才覆盖 env()，避免把浏览器自带的 safe-area 抹成 0
    document.body.classList.toggle('has-sat', t > 0);
    document.body.classList.toggle('has-sab', b > 0);
  };
  g.djApplyInsets = App.applyInsets;

  /* 原生侧系统主题变化时调用（Android onConfigurationChanged / 鸿蒙 onConfigurationUpdate） */
  g.__djSystemTheme = function (dark) {
    g.__djSystemDark = !!dark;
    if ((Store.get('theme') || 'auto') === 'auto') App.applyTheme();
  };

  App.applyTheme = function () {
    const mode = Store.get('theme') || 'auto';
    let eff = mode;
    if (mode === 'auto') {
      eff = systemDark() ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', eff);
      document.documentElement.dataset.mode = 'auto';
    } else {
      document.documentElement.setAttribute('data-theme', eff);
      document.documentElement.dataset.mode = eff;
    }
    App.applySkin();
  };

  // 皮肤：主色 / 渐变 / 背景（与深浅色正交，可自由搭配）
  App.applySkin = function () {
    const s = (g.Store && Store.settings) || {};
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    const skins = g.SKINS || [];
    const pid = s.skinPreset || 'default';
    const preset = skins.find(function (x) { return x.id === pid; }) || skins[0] || {};
    // 命中内置预设时以预设色板为准（方便统一调色），custom 才用用户存的色值
    const isPreset = pid !== 'custom' && !!preset.id;
    const accent = (isPreset ? preset.accent : s.skinAccent) || preset.accent || '#4c6fe0';
    const from = (isPreset ? preset.from : s.skinFrom) || preset.from || accent;
    const to = (isPreset ? preset.to : s.skinTo) || preset.to || accent;
    const root = document.documentElement;

    root.style.setProperty('--pri', accent);
    root.style.setProperty('--pri-2', to);

    // 主视觉卡：用主色压深，保证白字可读，同时不与背景融成一片
    const heroA = U.mixHex(accent, '#0d1117', dark ? 0.36 : 0.16);
    const heroB = U.mixHex(U.mixHex(accent, to, 0.45), '#0d1117', dark ? 0.46 : 0.26);
    root.style.setProperty('--hero-a', heroA);
    root.style.setProperty('--hero-b', heroB);
    root.style.setProperty('--pri-weak', dark ? U.mixHex(accent, '#101419', 0.82) : U.mixHex(accent, '#ffffff', 0.9));

    // 手机状态栏颜色跟随外观（PWA / 浏览器都生效）
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#0f1216' : U.mixHex(accent, '#ffffff', 0.62));

    // Android 壳：让原生状态栏跟着一起变色
    if (g.AndroidBridge && typeof g.AndroidBridge.setDark === 'function') {
      try { g.AndroidBridge.setDark(!!dark); } catch (e) {}
    }

    const alpha = Math.max(0.55, Math.min(1, s.surfaceAlpha == null ? 0.86 : U.num(s.surfaceAlpha)));
    root.style.setProperty('--surface', dark ? U.hexA('#141920', Math.max(0.7, alpha)) : U.hexA('#ffffff', alpha));

    const skinOn = pid !== 'default' || !!s.bgImage ||
      (s.bgSource === 'color' && !!s.bgColor &&
        ['#f5f6f8', (preset.bg || '').toLowerCase()].indexOf(s.bgColor.toLowerCase()) < 0);
    document.body.classList.toggle('skin-on', skinOn);
    if (!skinOn) { root.style.removeProperty('--app-bg'); return; }

    let bg;
    if (s.bgSource === 'image' && s.bgImage) {
      bg = 'url("' + s.bgImage + '") center / cover no-repeat fixed';
    } else if ((s.bgStyle || 'gradient') === 'gradient') {
      // 大面积背景：亮色大幅兑白、暗色大幅兑黑，保留色彩倾向，去掉刺眼的纯色块
      const c1 = dark ? U.mixHex(accent, '#0a0d12', 0.72) : U.mixHex(from, '#ffffff', 0.66);
      const c2 = dark ? U.mixHex(to, '#0a0d12', 0.82) : U.mixHex(to, '#ffffff', 0.76);
      bg = 'linear-gradient(168deg,' + c1 + ' 0%,' + c2 + ' 100%)';
    } else {
      bg = s.bgColor || (dark ? '#0f1216' : '#f5f6f8');
    }
    root.style.setProperty('--app-bg', bg);
  };

  function buildNav() {
    document.getElementById('navDesktop').innerHTML = NAV.map(function (n) {
      return '<button class="nav-item" data-key="' + n.key + '" data-hash="' + n.hash + '">' +
        '<span class="ico">' + n.icon + '</span><span>' + n.label + '</span>' +
        (n.key === 'recycle' ? '<span class="badge" data-badge="recycle">0</span>' : '') +
        '</button>';
    }).join('');

    document.getElementById('navMobile').innerHTML = MOBILE_NAV.map(function (k) {
      const n = NAV.find(function (x) { return x.key === k; });
      return '<button data-key="' + n.key + '" data-hash="' + n.hash + '"><span class="ico">' + n.icon + '</span><span>' + n.label + '</span></button>';
    }).join('');

    UI.$$('[data-hash]').forEach(function (b) {
      b.addEventListener('click', function () { App.go(b.dataset.hash); });
    });
  }

  App.refreshChrome = function () {
    const st = Store.stats();
    const el = document.getElementById('sidebarStat');
    if (el) el.innerHTML = '总资产<b>¥' + U.moneyBrief(st.current) + '</b>' + st.count + ' 件在册 · ' + st.deleted + ' 件待清理';
    UI.$$('[data-badge="recycle"]').forEach(function (b) {
      b.textContent = st.deleted;
      b.style.display = st.deleted ? '' : 'none';
    });
    const lk = document.getElementById('lockNowBtn');
    if (lk) lk.hidden = !Store.get('lockEnabled');
    UI.$$('.nav-item, .tabbar button').forEach(function (b) {
      b.classList.toggle('active', b.dataset.key === currentKey);
    });
    const back = document.getElementById('backBtn');
    if (back) back.hidden = !/^#\/item\//.test(location.hash);

    // FAB 跟随页面：心愿页新增心愿，其余新增物品
    const fab = document.getElementById('fab');
    if (fab) fab.setAttribute('aria-label', currentKey === 'wish' ? '新增心愿' : '新增物品');
  };

  App.go = function (hash) {
    if (location.hash === hash) App.route();
    else location.hash = hash;
  };

  /* 统一的返回手势 / 返回键入口：原生壳调用它，返回 true 表示网页已消费本次返回。
     顺序：先关弹窗，再退页面层级，最后才允许退出应用。 */
  g.__djBack = function () {
    if (g.UI && UI.closeTop && UI.closeTop()) return true;
    const hash = location.hash || '';
    if (/^#\/item\//.test(hash)) { App.go('#/items'); return true; }
    if (/^#\/(items|wish|manage|stocktake|stats|recycle|settings|theme)(\/|$)/.test(hash)) {
      App.go('#/dashboard');
      return true;
    }
    return false;
  };

  App.route = function () {
    if (!Store.items) return;
    const hash = location.hash || '#/dashboard';
    const parts = hash.replace(/^#\/?/, '').split('/');
    const key = parts[0] || 'dashboard';
    const view = document.getElementById('view');
    const wrap = document.querySelector('.content');
    if (wrap) wrap.scrollTop = 0;
    window.scrollTo(0, 0);

    try {
      if (key === 'item' && parts[1]) {
        currentKey = 'items';
        App.setTitle('物品详情');
        Views.items.renderDetail(parts[1]);
      } else if (key === 'items') {
        currentKey = 'items';
        App.setTitle('物品清单');
        Views.items.render();
      } else if (key === 'wish') {
        currentKey = 'wish';
        App.setTitle('心愿');
        Views.wish.render();
      } else if (key === 'theme') {
        currentKey = 'settings';
        App.setTitle('主题设置');
        Views.theme.render();
      } else if (key === 'manage') {
        currentKey = 'manage';
        App.setTitle('分类与位置');
        Views.manage.render();
      } else if (key === 'stocktake') {
        currentKey = 'stocktake';
        App.setTitle('盘点');
        Views.stocktake.render();
      } else if (key === 'stats') {
        currentKey = 'stats';
        App.setTitle('统计');
        Views.stats.render();
      } else if (key === 'recycle') {
        currentKey = 'recycle';
        App.setTitle('回收站');
        Views.recycle.render();
      } else if (key === 'settings') {
        currentKey = 'settings';
        App.setTitle('设置');
        Views.settings.render();
      } else {
        currentKey = 'dashboard';
        App.setTitle('资产概览');
        Views.dashboard.render();
      }
    } catch (e) {
      console.error(e);
      view.innerHTML = '<div class="card card-pad"><b>页面出错了</b><p class="small muted">' + U.esc(e.message) + '</p>' +
        '<button class="btn btn-sm" onclick="location.reload()">重新加载</button></div>';
    }
    App.refreshChrome();
    App.fixHScroll();
    if (g.requestAnimationFrame) g.requestAnimationFrame(App.fixHScroll);
  };

  /* ---------- 启动 / 锁屏 ---------- */
  function hideLock() {
    document.getElementById('lockScreen').classList.add('hidden');
    document.getElementById('app').classList.remove('hidden');
  }

  function showLock() {
    const ls = document.getElementById('lockScreen');
    ls.classList.remove('hidden');
    document.getElementById('app').classList.add('hidden');
    const input = document.getElementById('lockPin');
    const err = document.getElementById('lockErr');
    input.value = '';
    setTimeout(function () { input.focus(); }, 120);

    const tryUnlock = async function () {
      const h = await U.hashPin(input.value, Store.get('pinSalt') || '');
      if (h === Store.get('pinHash')) {
        hideLock();
        App.route();
      } else {
        err.textContent = '密码不正确，请重试';
        input.value = '';
        input.classList.add('shake');
        setTimeout(function () { input.classList.remove('shake'); }, 320);
        input.focus();
      }
    };
    const btn = document.getElementById('lockBtn');
    btn.onclick = tryUnlock;
    input.onkeydown = function (e) { if (e.key === 'Enter') tryUnlock(); };
  }

  function boot() {
    buildNav();
    App.applyTheme();

    // 从主屏幕图标启动、或运行在原生壳里时，给状态栏 / 导航栏留出安全区
    const shell = !!(g.AndroidBridge || g.ArkBridge || g.__ASSETBOX_NATIVE__);
    const standalone = shell || (g.matchMedia && g.matchMedia('(display-mode: standalone)').matches) || g.navigator.standalone;
    document.body.classList.toggle('pwa', !!standalone);

    // 系统主题在浏览器里变化时跟着切（原生壳走 __djSystemTheme 回调）
    if (g.matchMedia) {
      try {
        const mq = g.matchMedia('(prefers-color-scheme: dark)');
        const onMq = function () {
          if ((Store.get('theme') || 'auto') === 'auto') App.applyTheme();
        };
        if (mq.addEventListener) mq.addEventListener('change', onMq);
        else if (mq.addListener) mq.addListener(onMq);
      } catch (e) { /* 忽略 */ }
    }

    document.getElementById('themeBtn').addEventListener('click', async function () {
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      await Store.set('theme', isDark ? 'light' : 'dark');
      App.applyTheme();
    });

    // 长按主题按钮 → 打开主题设置页
    const tb = document.getElementById('themeBtn');
    let pressTimer = null;
    tb.addEventListener('pointerdown', function () {
      pressTimer = setTimeout(function () { App.go('#/theme'); }, 520);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) {
      tb.addEventListener(ev, function () { if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; } });
    });

    // 连点顶部页标题 5 次 → 运行环境诊断（视口 / 缩放 / 横向溢出元素）
    let tapN = 0, tapAt = 0;
    document.addEventListener('click', function (e) {
      const t = e.target;
      if (!t || !t.closest || !t.closest('.page-title')) return;
      const now = Date.now();
      tapN = now - tapAt < 900 ? tapN + 1 : 1;
      tapAt = now;
      if (tapN >= 5) { tapN = 0; App.showDiag(); }
    });

    // 窗口尺寸变化（鸿蒙 2in1 自由窗口可拖动改大小）后重新校正横向偏移
    g.addEventListener('resize', function () { App.fixHScroll(); });
    g.addEventListener('orientationchange', function () { setTimeout(App.fixHScroll, 300); });

    document.getElementById('quickAddBtn').addEventListener('click', function () {
      if (currentKey === 'wish') Views.wish.openForm(); else Views.items.openForm();
    });
    document.getElementById('fab').addEventListener('click', function () {
      if (currentKey === 'wish') Views.wish.openForm(); else Views.items.openForm();
    });
    document.getElementById('backBtn').addEventListener('click', function () { App.go('#/items'); });
    document.getElementById('lockNowBtn').addEventListener('click', function () { showLock(); });

    window.addEventListener('scroll', function () {
      const tb = document.querySelector('.topbar');
      if (tb) tb.classList.toggle('scrolled', window.scrollY > 4);
    }, { passive: true });

    if (g.matchMedia) {
      const mq = g.matchMedia('(prefers-color-scheme: dark)');
      const onChange = function () { if ((Store.get('theme') || 'auto') === 'auto') App.applyTheme(); };
      if (mq.addEventListener) mq.addEventListener('change', onChange);
      else if (mq.addListener) mq.addListener(onChange);
    }

    window.addEventListener('hashchange', function () { App.route(); });

    if (Store.get('lockEnabled') && Store.get('pinHash')) {
      showLock();
    } else {
      hideLock();
      if (!location.hash) location.hash = '#/dashboard';
      App.route();
    }
  }

  // 禁用手势缩放：viewport 的 user-scalable=no 在部分 WebView（第三方打包壳）会被忽略，
  // 这里再拦一层 gesture 事件；双击缩放交给 CSS 的 touch-action: pan-x pan-y 处理
  //（不拦 touchend，否则会连带把按钮 click 一起吃掉）
  function lockZoom() {
    ['gesturestart', 'gesturechange', 'gestureend'].forEach(function (t) {
      document.addEventListener(t, function (e) { e.preventDefault(); }, { passive: false });
    });
    // 兜底：Safari / 部分 WebView 会忽略 viewport，运行时改写一次
    const vp = document.querySelector('meta[name="viewport"]');
    if (vp) {
      vp.setAttribute('content',
        'width=device-width,initial-scale=1,maximum-scale=1,minimum-scale=1,user-scalable=no,viewport-fit=cover');
    }
  }

  /* 横向滚动自愈：某些壳（鸿蒙 2in1 自由窗口、第三方打包）会在渲染后把页面横向滚走，
     表现为「左边内容被裁掉、右边一片空白」。每次渲染 / 窗口尺寸变化后把横向偏移拉回 0。 */
  App.fixHScroll = function () {
    try {
      const de = document.documentElement;
      if (de.scrollLeft) de.scrollLeft = 0;
      if (document.body && document.body.scrollLeft) document.body.scrollLeft = 0;
      if (g.scrollX) g.scrollTo(0, g.scrollY || 0);
    } catch (e) { /* 忽略 */ }
    App.reportOverflow();
  };

  /* 找出真正把页面撑宽的元素（诊断用） */
  App.overflowInfo = function () {
    const de = document.documentElement;
    const w = de.clientWidth;
    const out = [];
    try {
      const all = document.body.querySelectorAll('*');
      for (let i = 0; i < all.length; i++) {
        const e = all[i];
        const r = e.getBoundingClientRect();
        if (r.width && r.right > w + 1) {
          const cls = (e.className && String(e.className).trim().split(/\s+/)[0]) || e.tagName;
          out.push({ s: cls, right: Math.round(r.right), w: Math.round(r.width) });
        }
      }
    } catch (e) { /* 忽略 */ }
    out.sort(function (a, b) { return b.right - a.right; });
    return out.slice(0, 3);
  };

  /* 横向溢出时在屏幕左下角挂一个提示条：点开就是诊断详情。
     这样在只在特定壳里复现的问题，用户截一张图就能定位到具体元素。 */
  App.reportOverflow = function () {
    const de = document.documentElement;
    const over = de.scrollWidth - de.clientWidth;
    let el = document.getElementById('ovfBadge');
    if (over <= 2) { if (el) el.remove(); return; }
    const info = App.overflowInfo();
    if (!el) {
      el = document.createElement('div');
      el.id = 'ovfBadge';
      el.style.cssText = 'position:fixed;left:8px;bottom:calc(78px + env(safe-area-inset-bottom));z-index:400;' +
        'max-width:66vw;padding:6px 9px;border-radius:9px;background:rgba(214,72,72,.94);color:#fff;' +
        'font:10.5px/1.45 ui-monospace,Menlo,monospace;word-break:break-all;box-shadow:0 4px 14px rgba(0,0,0,.22)';
      el.addEventListener('click', function () { App.showDiag(); });
      document.body.appendChild(el);
    }
    el.textContent = '布局溢出 ' + over + 'px（' + de.clientWidth + '/' + de.scrollWidth + '）' +
      (info.length ? ' · ' + info.map(function (o) { return o.s + ' ' + o.w + 'px'; }).join(' , ') : '');
  };

  /* 诊断浮层（连点顶部标题 5 次）：把视口 / 缩放 / 横向溢出元素打成一张卡片，
     用户截一张图就能定位只在特定壳里出现的问题 */
  App.showDiag = function () {
    const de = document.documentElement;
    const cs = g.getComputedStyle(document.body);
    const vv = g.visualViewport;
    let over = [];
    try {
      const all = document.body.querySelectorAll('*');
      const w = de.clientWidth;
      for (let i = 0; i < all.length && over.length < 5; i++) {
        const el = all[i];
        const r = el.getBoundingClientRect();
        if (r.width && (r.right > w + 1 || r.left < -1)) {
          over.push((el.className || el.tagName) + ' ' + Math.round(r.left) + '→' + Math.round(r.right));
        }
      }
    } catch (e) { /* 忽略 */ }
    const rows = [
      ['innerWidth × innerHeight', g.innerWidth + ' × ' + g.innerHeight],
      ['clientWidth / scrollWidth', de.clientWidth + ' / ' + de.scrollWidth],
      ['scrollX / scrollY', Math.round(g.scrollX) + ' / ' + Math.round(g.scrollY)],
      ['screen / dpr', (screen.width || 0) + '×' + (screen.height || 0) + ' / ' + (g.devicePixelRatio || 1)],
      ['visualViewport', vv ? Math.round(vv.width) + '×' + Math.round(vv.height) + ' scale ' + vv.scale.toFixed(2) : 'n/a'],
      ['body 字号', cs.fontSize],
      ['横向溢出元素', over.length ? over.join(' ｜ ') : '无']
    ];
    const html = rows.map(function (r) {
      return '<div class="row small" style="gap:8px;align-items:flex-start;padding:3px 0">' +
        '<b style="flex:0 0 45%;font-weight:600">' + r[0] + '</b>' +
        '<span style="flex:1;min-width:0;word-break:break-all;color:var(--tx-2)">' + U.esc(String(r[1])) + '</span></div>';
    }).join('');
    UI.modal({ title: '运行环境诊断', body: '<div style="max-height:52vh;overflow:auto">' + html + '</div>' });
  };

  /* 离线状态提示：数据本来就在本机（IndexedDB），断网不影响读写；
     只是第三方「网址打包」的壳在断网时连页面都拉不到，这里给出明确提示而不是白屏。 */
  /* 离线提示
     - 原生壳（鸿蒙 ArkWeb / 安卓内置包）网页资源就在安装包里，断网照常打开，
       而且它们的 navigator.onLine 常年是 false（未注册网络回调），会把提示一直挂出来 → 直接跳过。
     - 网页版只在真断网时显示，放底部 tabbar 上方，避免遮挡顶栏标题。 */
  App.watchOffline = function () {
    if (g.__ASSETBOX_NATIVE__) return;
    function paint(off) {
      let el = document.getElementById('offBadge');
      if (!off) { if (el) el.remove(); return; }
      if (!el) {
        el = document.createElement('div');
        el.id = 'offBadge';
        el.style.cssText = 'position:fixed;left:50%;bottom:calc(72px + env(safe-area-inset-bottom));' +
          'transform:translateX(-50%);z-index:60;padding:4px 11px;border-radius:999px;' +
          'background:rgba(17,20,28,.72);color:#fff;font-size:11px;font-weight:500;' +
          'letter-spacing:.2px;pointer-events:none;white-space:nowrap';
        document.body.appendChild(el);
      }
      el.textContent = '离线 · 数据仍在本机';
    }
    g.addEventListener('online', function () { paint(false); UI.toast('已恢复联网'); });
    g.addEventListener('offline', function () { paint(true); });
    paint(g.navigator.onLine === false);
  };

  async function main() {
    try {
      lockZoom();
      await DB.init();
      await Store.init();
      boot();
      App.watchOffline();

      // PWA：仅在 http(s) 下注册；file:// 或原生壳（资源已内置）时跳过。
      // 注册成功后 SW 会预缓存整套外壳 —— 联网打开过一次，之后断网也能用。
      if (g.navigator.serviceWorker && /^https?:$/.test(location.protocol) && !g.__ASSETBOX_NATIVE__) {
        g.navigator.serviceWorker.register('sw.js').then(function (reg) {
          try {
            if (reg.waiting) reg.waiting.postMessage('SKIP_WAITING');
            reg.addEventListener('updatefound', function () {
              const w = reg.installing;
              if (w) w.addEventListener('statechange', function () {
                if (w.state === 'installed' && reg.waiting) reg.waiting.postMessage('SKIP_WAITING');
              });
            });
          } catch (e) { /* 忽略 */ }
        }).catch(function () {});
      }
      if (DB.isMemoryOnly()) {
        setTimeout(function () { UI.toast('浏览器禁止本地存储，本次数据仅保存在内存中，请改用本地服务器方式打开', 'err'); }, 600);
      } else if (DB.isFallback()) {
        setTimeout(function () { UI.toast('当前环境使用 localStorage 降级存储，建议用本地服务器打开以启用完整能力'); }, 800);
      }
    } catch (e) {
      console.error(e);
      document.body.innerHTML = '<div style="padding:40px;font-family:sans-serif"><h2>启动失败</h2><p>' + U.esc(e.message) + '</p></div>';
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', main);
  else main();
})(window);
