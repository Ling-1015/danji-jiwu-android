/* ===== 主题设置 ===== */
(function (g) {
  'use strict';

  const Views = g.Views = g.Views || {};

  // 主题预设：accent 决定主色，from/to 决定渐变，bg 是推荐背景底色
  // 色板原则：大面积（背景/卡片）低饱和柔和，点缀（按钮/数值）保留一点鲜度
  const SKINS = g.SKINS = [
    { id: 'default', name: '默认', sub: '雾蓝紫', from: '#A9C0F5', to: '#C3ADF0', accent: '#4C6FE0', bg: '#F4F6FA' },
    { id: 'orange', name: '橘子海', sub: '奶油暖橙', from: '#FFD6B0', to: '#F7B49A', accent: '#D9784E', bg: '#FCF6F0' },
    { id: 'mint', name: '薄荷晴空', sub: '清爽薄荷', from: '#B8E8D6', to: '#93D9BA', accent: '#2E9B77', bg: '#F3FAF6' },
    { id: 'aqua', name: '碧海晴空', sub: '海盐青', from: '#B6E6EC', to: '#96D2DE', accent: '#2C8FA6', bg: '#F0F8FA' },
    { id: 'rose', name: '晨露玫瑰', sub: '柔粉', from: '#FBD3DE', to: '#F2AFC1', accent: '#CF6183', bg: '#FDF4F7' },
    { id: 'lime', name: '青柠玻璃', sub: '青柠黄绿', from: '#E4EFB2', to: '#C9DE94', accent: '#6E8C3A', bg: '#F9FBEE' }
  ];

  const ACCENTS = ['#4C6FE0', '#7A5CD6', '#D9784E', '#CF6183', '#2E9B77', '#2C8FA6', '#6E8C3A', '#D89A3C', '#D0575B', '#3B4453'];
  const BG_COLORS = ['#FCF6F0', '#F3FAF6', '#F0F8FA', '#FDF4F7', '#F9FBEE', '#F1EEF9', '#F4F6FA', '#EAEEF4'];
  const BG_IMAGES = []; // 预留：内置背景图

  function skinOf(id) {
    return SKINS.find(function (s) { return s.id === id; }) || SKINS[0];
  }

  function apply() {
    if (g.App && g.App.applySkin) g.App.applySkin();
  }

  Views.theme = {
    render: function () {
      const self = this;
      const s = Store.settings;
      const cur = skinOf(s.skinPreset || 'default');
      const view = document.getElementById('view');
      const wrap = document.querySelector('.content');
      const keepScroll = wrap ? wrap.scrollTop : 0;

      const themeMode = s.theme || 'auto';
      const bgSource = s.bgSource || 'color';
      const bgStyle = s.bgStyle || 'gradient';
      const alpha = Math.round((s.surfaceAlpha == null ? 0.86 : U.num(s.surfaceAlpha)) * 100);

      const skinCards = SKINS.map(function (k) {
        const on = (s.skinPreset || 'default') === k.id;
        return '<button class="skin-card' + (on ? ' on' : '') + '" data-skin="' + k.id + '">' +
          '<span class="skin-thumb" style="background:linear-gradient(150deg,' + k.from + ',' + k.to + ')">' +
            (on ? '<i class="skin-check">✓</i>' : '') +
          '</span>' +
          '<b>' + k.name + '</b><small>' + k.sub + '</small>' +
        '</button>';
      }).join('');

      const swatches = BG_COLORS.map(function (c) {
        return '<button class="swatch' + ((s.bgColor || '').toLowerCase() === c.toLowerCase() ? ' on' : '') + '" data-bg="' + c + '" style="background:' + c + '" title="' + c + '"></button>';
      }).join('');

      const accentDots = ACCENTS.map(function (c) {
        return '<button class="swatch' + ((s.skinAccent || '').toLowerCase() === c.toLowerCase() ? ' on' : '') + '" data-accent="' + c + '" style="background:' + c + '"></button>';
      }).join('');

      view.innerHTML =
        // 当前外观
        '<div class="card section">' +
          '<div class="card-head"><h3>当前外观</h3><span class="sub">' + (themeMode === 'auto' ? '跟随系统' : themeMode === 'dark' ? '深色' : '浅色') + '</span></div>' +
          '<div class="card-pad">' +
            '<div class="skin-preview">' +
              '<div class="sp-name">' + cur.name + '</div>' +
              '<div class="sp-sub">' + cur.sub + ' · ' + (bgSource === 'image' ? '图片背景' : bgStyle === 'gradient' ? '渐变背景' : '纯色背景') + '</div>' +
              '<div class="sp-row">' +
                '<span class="sp-chip">主色 ' + (s.skinAccent || cur.accent) + '</span>' +
                '<span class="sp-chip">卡片 ' + alpha + '%</span>' +
              '</div>' +
            '</div>' +
            '<div class="skin-mode">' +
              '<span class="lbl">深浅色</span>' +
              '<div class="seg" id="modeSeg">' +
                '<button data-mode="auto" class="' + (themeMode === 'auto' ? 'on' : '') + '">自动</button>' +
                '<button data-mode="light" class="' + (themeMode === 'light' ? 'on' : '') + '">浅色</button>' +
                '<button data-mode="dark" class="' + (themeMode === 'dark' ? 'on' : '') + '">深色</button>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +

        // 预设
        '<div class="card section">' +
          '<div class="card-head"><h3>主题预设</h3><span class="sub">点一下立即生效</span></div>' +
          '<div class="card-pad"><div class="skin-grid">' + skinCards + '</div></div>' +
        '</div>' +

        // 自定义主色
        '<div class="card section">' +
          '<div class="card-head"><h3>自定义主色</h3></div>' +
          '<div class="card-pad">' +
            '<div class="swatch-row">' + accentDots + '</div>' +
            '<div class="color-line">' +
              '<label>精确取色</label>' +
              '<input type="color" id="accentPick" value="' + (s.skinAccent || cur.accent) + '">' +
              '<span class="mono small muted">' + (s.skinAccent || cur.accent) + '</span>' +
            '</div>' +
          '</div>' +
        '</div>' +

        // 背景
        '<div class="card section">' +
          '<div class="card-head"><h3>背景</h3></div>' +
          '<div class="card-pad">' +
            '<div class="opt-row"><span class="lbl">背景来源</span>' +
              '<div class="seg" id="srcSeg">' +
                '<button data-src="color" class="' + (bgSource === 'color' ? 'on' : '') + '">颜色</button>' +
                '<button data-src="image" class="' + (bgSource === 'image' ? 'on' : '') + '">图片</button>' +
              '</div></div>' +

            '<div class="opt-row"><span class="lbl">填充方式</span>' +
              '<div class="seg" id="styleSeg">' +
                '<button data-style="solid" class="' + (bgStyle === 'solid' ? 'on' : '') + '">纯色</button>' +
                '<button data-style="gradient" class="' + (bgStyle === 'gradient' ? 'on' : '') + '">渐变</button>' +
              '</div></div>' +

            '<div id="colorBox"' + (bgSource === 'image' ? ' hidden' : '') + '>' +
              '<div class="swatch-row">' + swatches + '</div>' +
              '<div class="color-line"><label>自定义背景色</label>' +
                '<input type="color" id="bgPick" value="' + (s.bgColor || cur.bg) + '">' +
                '<span class="mono small muted">' + (s.bgColor || cur.bg) + '</span></div>' +
            '</div>' +

            '<div id="imageBox"' + (bgSource === 'image' ? '' : ' hidden') + '>' +
              (s.bgImage
                ? '<div class="bg-preview" style="background-image:url(' + s.bgImage + ')"></div>'
                : '<div class="bg-empty">还没有背景图<br><span class="small muted">建议竖图或横图，自动铺满裁切</span></div>') +
              '<div class="row" style="gap:8px;margin-top:10px">' +
                '<button class="btn btn-sm btn-primary" id="bgUpload">' + (s.bgImage ? '更换图片' : '选择图片') + '</button>' +
                (s.bgImage ? '<button class="btn btn-sm" id="bgClear">移除</button>' : '') +
              '</div>' +
              '<input type="file" id="bgFile" accept="image/*" hidden>' +
            '</div>' +

            '<div class="opt-row" style="margin-top:14px"><span class="lbl">卡片透明度</span>' +
              '<input type="range" id="alphaRange" min="55" max="100" value="' + alpha + '" style="flex:1">' +
              '<span class="mono small" id="alphaVal">' + alpha + '%</span></div>' +
          '</div>' +
        '</div>' +

        '<p class="small muted" style="text-align:center;margin:16px 0">换个颜色，记东西的心情也不一样 🌈</p>';

      /* ---- 事件 ---- */
      UI.$$('[data-skin]').forEach(function (b) {
        b.addEventListener('click', async function () {
          const k = skinOf(b.dataset.skin);
          await Store.set('skinPreset', k.id);
          await Store.set('skinAccent', k.accent);
          await Store.set('skinFrom', k.from);
          await Store.set('skinTo', k.to);
          await Store.set('bgColor', k.bg);
          if (!Store.get('bgStyle')) await Store.set('bgStyle', 'gradient');
          if (!Store.get('bgSource')) await Store.set('bgSource', 'color');
          apply();
          self.render();
          UI.toast('已切换：' + k.name, 'ok');
        });
      });

      UI.$$('#modeSeg button').forEach(function (b) {
        b.addEventListener('click', async function () {
          await Store.set('theme', b.dataset.mode);
          g.App.applyTheme();
          apply();
          self.render();
        });
      });

      UI.$$('[data-accent]').forEach(function (b) {
        b.addEventListener('click', async function () {
          await Store.set('skinAccent', b.dataset.accent);
          await Store.set('skinPreset', 'custom');
          apply();
          self.render();
        });
      });

      const pick = document.getElementById('accentPick');
      if (pick) pick.addEventListener('input', async function () {
        await Store.set('skinAccent', pick.value);
        await Store.set('skinPreset', 'custom');
        apply();
        const tag = pick.parentElement.querySelector('.mono');
        if (tag) tag.textContent = pick.value;
        UI.$$('[data-accent]').forEach(function (x) { x.classList.toggle('on', x.dataset.accent.toLowerCase() === pick.value.toLowerCase()); });
        const pv = document.querySelector('.sp-name');
        if (pv) pv.textContent = '自定义';
      });

      UI.$$('#srcSeg button').forEach(function (b) {
        b.addEventListener('click', async function () {
          await Store.set('bgSource', b.dataset.src);
          apply();
          self.render();
        });
      });

      UI.$$('#styleSeg button').forEach(function (b) {
        b.addEventListener('click', async function () {
          await Store.set('bgStyle', b.dataset.style);
          await Store.set('bgSource', 'color');
          apply();
          self.render();
        });
      });

      UI.$$('[data-bg]').forEach(function (b) {
        b.addEventListener('click', async function () {
          await Store.set('bgColor', b.dataset.bg);
          await Store.set('bgSource', 'color');
          await Store.set('bgStyle', 'solid');
          apply();
          self.render();
        });
      });

      const bgPick = document.getElementById('bgPick');
      if (bgPick) bgPick.addEventListener('input', async function () {
        await Store.set('bgColor', bgPick.value);
        await Store.set('bgSource', 'color');
        apply();
        const tag = bgPick.parentElement.querySelector('.mono');
        if (tag) tag.textContent = bgPick.value;
      });

      const upBtn = document.getElementById('bgUpload');
      const fileInput = document.getElementById('bgFile');
      if (upBtn && fileInput) {
        upBtn.addEventListener('click', function () { fileInput.click(); });
        fileInput.addEventListener('change', async function (e) {
          const f = (e.target.files || [])[0];
          if (!f) return;
          UI.toast('正在处理图片…');
          let blob = await U.compressImage(f, 1600, 0.78);
          let durl;
          try { durl = await U.blobToDataURL(blob); } catch (err) { durl = ''; }
          if (!durl) return UI.toast('图片处理失败', 'err');
          await Store.set('bgImage', durl);
          await Store.set('bgSource', 'image');
          apply();
          self.render();
          UI.toast('背景已更换', 'ok');
        });
      }

      const clr = document.getElementById('bgClear');
      if (clr) clr.addEventListener('click', async function () {
        await Store.set('bgImage', '');
        await Store.set('bgSource', 'color');
        apply();
        self.render();
        UI.toast('已移除背景图', 'ok');
      });

      const range = document.getElementById('alphaRange');
      if (range) {
        range.addEventListener('input', async function () {
          const v = U.num(range.value, 86) / 100;
          document.getElementById('alphaVal').textContent = range.value + '%';
          await Store.set('surfaceAlpha', v);
          apply();
        });
      }

      if (wrap) wrap.scrollTop = keepScroll;
    }
  };
})(window);
