/* ===== 分类 / 位置 / 标签 / 回收站 ===== */
(function (g) {
  'use strict';
  const V = g.Views = g.Views || {};

  let tab = 'cat';

  function treeHtml(list, kind) {
    const out = [];
    const isCat = kind === 'cat';
    const walk = function (parentId, depth, prefix) {
      const nodes = Store.childrenOf(list, parentId);
      nodes.forEach(function (n, idx) {
        const isLast = idx === nodes.length - 1;
        const branch = depth ? (isLast ? '└ ' : '├ ') : '';
        const inherit = isCat && !n.icon ? Store.nodeIcon(kind, n.parentId) : '';
        const ico = n.icon || inherit;
        out.push(
          '<div class="tree-node" style="padding-left:' + (12 + depth * 18) + 'px">' +
            '<span class="muted small" style="flex:0 0 auto">' + branch + '</span>' +
            (isCat
              ? '<button class="node-ico' + (n.icon ? ' own' : '') + '" data-icon="' + n.id + '" title="' +
                (n.icon ? '点击更换图标' : '点击设置图标') + '">' + (ico || '🏷️') + '</button>'
              : '') +
            '<span class="nm">' + U.esc(n.name) + '</span>' +
            '<span class="cnt">' + Store.countInNode(kind, n.id) + ' 件</span>' +
            '<span class="acts">' +
              '<button class="mini-btn" data-add="' + n.id + '" title="添加子级">＋</button>' +
              '<button class="mini-btn" data-rename="' + n.id + '" title="重命名">✎</button>' +
              '<button class="mini-btn" data-del="' + n.id + '" title="删除">✕</button>' +
            '</span>' +
          '</div>'
        );
        walk(n.id, depth + 1, prefix + (isLast ? '  ' : '│ '));
      });
    };
    walk('', 0, '');
    return out.join('');
  }

  V.manage = {
    render: function () {
      const self = this;
      const meta = Store.kindMeta(tab);
      const isStatus = tab === 'status';
      const list = (tab === 'tag' || isStatus) ? [] : Store.nodeList(tab);
      const label = isStatus ? '状态' : (tab === 'tag' ? '标签' : meta.label);
      const rows = isStatus
        ? Store.statusList.map(function (s) {
            const cnt = Store.activeItems().filter(function (i) { return Store.displayStatus(i) === s.key; }).length;
            return '<div class="tree-node">' +
              '<span class="nm">' + UI.statusPill(s.key) +
                (s.builtin ? '' : ' <span class="small muted">自定义</span>') +
                (s.auto ? ' <span class="small muted">到期自动</span>' : '') + '</span>' +
              '<span class="cnt">' + cnt + ' 件</span>' +
              '<span class="acts">' +
                '<button class="mini-btn" data-strename="' + s.key + '" title="重命名">✎</button>' +
                (s.builtin ? '' : '<button class="mini-btn" data-stdel="' + s.key + '" title="删除">✕</button>') +
              '</span></div>';
          }).join('')
        : tab === 'tag'
        ? Store.tags.slice().sort(function (a, b) { return (a.sort || 0) - (b.sort || 0); }).map(function (t) {
            const cnt = Store.activeItems().filter(function (i) { return (i.tags || []).indexOf(t.id) >= 0; }).length;
            return '<div class="tree-node"><span class="nm">' + U.esc(t.name) + '</span><span class="cnt">' + cnt + ' 件</span>' +
              '<span class="acts"><button class="mini-btn" data-tagrename="' + t.id + '">✎</button><button class="mini-btn" data-tagdel="' + t.id + '">✕</button></span></div>';
          }).join('')
        : treeHtml(list, tab);

      document.getElementById('view').innerHTML =
        '<div class="toolbar">' +
          '<div class="seg" id="mTabs">' +
            '<button data-tab="cat" class="' + (tab === 'cat' ? 'on' : '') + '">分类</button>' +
            '<button data-tab="loc" class="' + (tab === 'loc' ? 'on' : '') + '">存放位置</button>' +
            '<button data-tab="chan" class="' + (tab === 'chan' ? 'on' : '') + '">购买渠道</button>' +
            '<button data-tab="tag" class="' + (tab === 'tag' ? 'on' : '') + '">标签</button>' +
            '<button data-tab="status" class="' + (tab === 'status' ? 'on' : '') + '">状态</button>' +
          '</div>' +
          '<span class="spacer"></span>' +
          '<button class="btn btn-sm btn-primary" id="mAdd">+ 新增' + (isStatus ? '状态' : label) + '</button>' +
        '</div>' +
        '<div class="card">' + (rows || '<div class="card-pad muted small">还没有' + label + '，点击右上角新增。</div>') + '</div>' +
        '<p class="small muted" style="margin:12px 4px">' +
          (isStatus ? '物品状态可自由增删改名。内置 6 种不可删除；「已过期」会把到期日已过的物品自动归入（手动指定过状态的物品除外）。删除自定义状态时，用到它的物品回到「在用」。'
            : tab === 'tag' ? '标签用于与分类互补的多维标记，如「贵重」「保修中」「闲置」。'
            : tab === 'chan' ? '购买渠道可自由增删改（如淘宝、京东、拼多多、闲鱼、线下门店）；录入物品时选择后，列表、筛选和报表都能按渠道统计。'
            : tab === 'cat' ? '支持多级分类：点击「＋」添加子级，点左侧虚线图标可从内置图标库换成任意图标（子分类没单独设置时沿用父分类图标）；删除时子级会一并删除，关联物品自动置为' + meta.empty + '。'
            : '支持多级' + label + '：点击「＋」可在该节点下添加子级；删除时子级会一并删除，关联物品自动置为' + meta.empty + '。') +
        '</p>';

      UI.$$('#mTabs button').forEach(function (b) {
        b.addEventListener('click', function () { tab = b.dataset.tab; self.render(); });
      });

      document.getElementById('mAdd').addEventListener('click', function () {
        if (tab === 'tag') self.addTag();
        else if (tab === 'status') self.addStatus();
        else self.addNode('', tab);
      });

      UI.$$('[data-add]').forEach(function (b) {
        b.addEventListener('click', function () { self.addNode(b.dataset.add, tab); });
      });
      UI.$$('[data-rename]').forEach(function (b) {
        b.addEventListener('click', function () { self.renameNode(b.dataset.rename, tab); });
      });
      UI.$$('[data-icon]').forEach(function (b) {
        b.addEventListener('click', function () { self.pickNodeIcon(b.dataset.icon, tab); });
      });
      UI.$$('[data-del]').forEach(function (b) {
        b.addEventListener('click', async function () {
          const kind = tab;
          const km = Store.kindMeta(kind);
          const name = Store.nodeList(kind).find(function (x) { return x.id === b.dataset.del; });
          const sub = Store.descendantsOf(Store.nodeList(kind), b.dataset.del).length;
          const ok = await UI.confirm('删除' + km.label + '「' + U.esc(name ? name.name : '') + '」' +
            (sub ? '及其 ' + sub + ' 个子级' : '') + '？关联物品的该项将变为' + km.empty + '。', { danger: true, okText: '删除' });
          if (!ok) return;
          await Store.deleteNode(kind, b.dataset.del);
          UI.toast('已删除', 'ok');
          self.render();
        });
      });
      UI.$$('[data-tagdel]').forEach(function (b) {
        b.addEventListener('click', async function () {
          const t = Store.tags.find(function (x) { return x.id === b.dataset.tagdel; });
          const ok = await UI.confirm('删除标签「' + U.esc(t ? t.name : '') + '」？物品上的该标签也会移除。', { danger: true, okText: '删除' });
          if (!ok) return;
          await Store.deleteTag(b.dataset.tagdel);
          UI.toast('已删除', 'ok'); self.render();
        });
      });
      UI.$$('[data-tagrename]').forEach(function (b) {
        b.addEventListener('click', async function () {
          const t = Store.tags.find(function (x) { return x.id === b.dataset.tagrename; });
          const v = await UI.promptText({ title: '重命名标签', label: '名称', value: t ? t.name : '' });
          if (!v) return;
          t.name = v; await DB.put('tags', t); self.render();
        });
      });

      UI.$$('[data-strename]').forEach(function (b) {
        b.addEventListener('click', function () { self.renameStatus(b.dataset.strename); });
      });
      UI.$$('[data-stdel]').forEach(function (b) {
        b.addEventListener('click', function () { self.deleteStatus(b.dataset.stdel); });
      });
    },

    addStatus: async function () {
      const name = await UI.promptText({ title: '新增状态', label: '状态名称', placeholder: '如：待维修 / 送人 / 报废' });
      if (!name) return;
      if (Store.statusList.some(function (s) { return s.label === name; })) return UI.toast('该状态已存在', 'err');
      const list = Store.statusList.concat([{ key: U.uid('st'), label: name, cls: '', builtin: false }]);
      await Store.saveStatusList(list);
      UI.toast('已新增状态', 'ok');
      this.render();
    },

    renameStatus: async function (key) {
      const cur = Store.statusList.find(function (s) { return s.key === key; });
      if (!cur) return;
      const name = await UI.promptText({ title: '重命名状态', label: '状态名称', value: cur.label });
      if (!name) return;
      const list = Store.statusList.map(function (s) {
        return s.key === key ? Object.assign({}, s, { label: name }) : s;
      });
      await Store.saveStatusList(list);
      UI.toast('已保存', 'ok');
      this.render();
    },

    deleteStatus: async function (key) {
      const cur = Store.statusList.find(function (s) { return s.key === key; });
      if (!cur || cur.builtin) return;
      const used = Store.activeItems().filter(function (i) { return i.status === key; });
      const ok = await UI.confirm('删除状态「' + U.esc(cur.label) + '」？' +
        (used.length ? used.length + ' 件物品将回到「在用」状态。' : '当前没有物品使用该状态。'), { danger: true, okText: '删除' });
      if (!ok) return;
      await Store.saveStatusList(Store.statusList.filter(function (s) { return s.key !== key; }));
      for (const it of used) await Store.saveItem({ id: it.id, status: 'inuse', statusLocked: false });
      UI.toast('已删除', 'ok');
      this.render();
    },

    addNode: async function (parentId, kind) {
      const meta = Store.kindMeta(kind);
      const list = Store.nodeList(kind);
      const parentName = parentId ? Store.pathOf(list, parentId) : '';
      const ph = { cat: '如：家电 / 手机', loc: '如：衣柜', chan: '如：得物 / 微信小店' }[kind] || '';
      const v = await UI.promptText({
        title: (parentId ? '在「' + parentName + '」下新增' : '新增') + meta.label,
        label: '名称', placeholder: ph
      });
      if (!v) return;
      let icon = '';
      if (kind === 'cat') {
        // 图标可跳过（取消 = 不设图标，之后仍可在列表里点击图标设置）
        const picked = await UI.pickIcon('', '给「' + v + '」选个图标');
        icon = picked || '';
      }
      await Store.saveNode(kind, { name: v, parentId: parentId, icon: icon });
      UI.toast('已新增', 'ok');
      this.render();
    },

    pickNodeIcon: async function (id, kind) {
      const list = Store.nodeList(kind);
      const node = list.find(function (x) { return x.id === id; });
      if (!node) return;
      const picked = await UI.pickIcon(node.icon || '', '「' + node.name + '」的图标');
      if (picked === null) return;
      await Store.saveNode(kind, { id: id, name: node.name, parentId: node.parentId, icon: picked });
      UI.toast(picked ? '图标已更新' : '已恢复默认图标', 'ok');
      this.render();
    },

    renameNode: async function (id, kind) {
      const list = Store.nodeList(kind);
      const node = list.find(function (x) { return x.id === id; });
      if (!node) return;
      const v = await UI.promptText({ title: '重命名', label: '名称', value: node.name });
      if (!v) return;
      await Store.saveNode(kind, { id: id, name: v, parentId: node.parentId });
      this.render();
    },

    addTag: async function () {
      const v = await UI.promptText({ title: '新增标签', label: '标签名称', placeholder: '如：贵重' });
      if (!v) return;
      await Store.addTag(v);
      this.render();
    }
  };

  /* ---------------- 回收站 ---------------- */
  V.recycle = {
    render: function () {
      const self = this;
      const list = Store.deletedItems().sort(function (a, b) { return String(b.deletedAt || '').localeCompare(String(a.deletedAt || '')); });
      document.getElementById('view').innerHTML =
        '<div class="toolbar">' +
          '<span class="small muted">共 ' + list.length + ' 件已删除物品，可恢复或彻底删除</span>' +
          '<span class="spacer"></span>' +
          (list.length ? '<button class="btn btn-sm btn-danger" id="clearAll">清空回收站</button>' : '') +
        '</div>' +
        (list.length ? '<div class="item-list">' + list.map(function (it) {
          return '<div class="item-card" style="cursor:default">' +
            '<div class="thumb">' + (Store.thumbOf(it) ? '<img src="' + Store.thumbOf(it) + '" alt="">' : UI.iconFor(it)) + '</div>' +
            '<div class="item-main"><div class="nm">' + U.esc(it.name) + '</div>' +
              '<div class="meta">' + U.esc(Store.catName(it.categoryId)) + ' · 删除于 ' + U.fmtDateTime(it.deletedAt) + '</div></div>' +
            '<div class="row" style="gap:6px"><button class="btn btn-sm" data-restore="' + it.id + '">恢复</button>' +
              '<button class="btn btn-sm btn-danger" data-purge="' + it.id + '">彻底删除</button></div>' +
          '</div>';
        }).join('') + '</div>' : UI.empty('🗑️', '回收站是空的', '删除的物品会先放在这里，随时可恢复'));

      UI.$$('[data-restore]').forEach(function (b) {
        b.addEventListener('click', async function () {
          await Store.restore(b.dataset.restore);
          UI.toast('已恢复', 'ok'); self.render(); if (g.App) g.App.refreshChrome();
        });
      });
      UI.$$('[data-purge]').forEach(function (b) {
        b.addEventListener('click', async function () {
          const ok = await UI.confirm('彻底删除后<b>无法恢复</b>（含照片），确定继续？', { danger: true, okText: '彻底删除' });
          if (!ok) return;
          await Store.purge(b.dataset.purge);
          UI.toast('已彻底删除', 'ok'); self.render(); if (g.App) g.App.refreshChrome();
        });
      });
      const ca = document.getElementById('clearAll');
      if (ca) ca.addEventListener('click', async function () {
        const ok = await UI.confirm('清空回收站将<b>永久删除</b> ' + list.length + ' 件物品及其照片，确定继续？', { danger: true, okText: '清空' });
        if (!ok) return;
        const n = await Store.purgeAllDeleted();
        UI.toast('已清空 ' + n + ' 件', 'ok'); self.render();
      });
    }
  };
})(window);
