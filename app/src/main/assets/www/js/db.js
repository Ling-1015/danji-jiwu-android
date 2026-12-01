/* ===== 存储层：IndexedDB（localStorage 降级） ===== */
(function (g) {
  'use strict';

  const DB_NAME = 'assetbox';
  const DB_VER = 3; // v3: 新增 wishes（心愿）仓库，升级时自动补齐，不影响既有数据
  const STORES = ['items', 'wishes', 'categories', 'locations', 'channels', 'tags', 'images', 'stocktakes', 'settings'];
  const LS_PREFIX = 'assetbox::';

  let dbPromise = null;
  let fallback = false;

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      if (!g.indexedDB) return reject(new Error('no indexedDB'));
      let req;
      try { req = g.indexedDB.open(DB_NAME, DB_VER); } catch (e) { return reject(e); }
      req.onupgradeneeded = function () {
        const db = req.result;
        STORES.forEach(function (s) {
          if (db.objectStoreNames.contains(s)) return;
          if (s === 'settings') db.createObjectStore(s, { keyPath: 'key' });
          else if (s === 'images') {
            const st = db.createObjectStore(s, { keyPath: 'id' });
            st.createIndex('itemId', 'itemId', { unique: false });
          } else db.createObjectStore(s, { keyPath: 'id' });
        });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('open failed')); };
      req.onblocked = function () { reject(new Error('db blocked')); };
    });
    return dbPromise;
  }

  // ---- localStorage 降级实现（不可用时退化为内存存储，保证应用可启动） ----
  const memStore = {};
  let lsBroken = false;
  function lsGet(store) {
    if (!lsBroken) {
      try { return JSON.parse(localStorage.getItem(LS_PREFIX + store) || '[]'); } catch (e) { lsBroken = true; }
    }
    return memStore[store] || [];
  }
  function lsSet(store, arr) {
    memStore[store] = arr;
    if (!lsBroken) {
      try { localStorage.setItem(LS_PREFIX + store, JSON.stringify(arr)); } catch (e) { lsBroken = true; }
    }
  }

  function tx(store, mode, fn) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        const t = db.transaction(store, mode);
        const st = t.objectStore(store);
        let out;
        try { out = fn(st); } catch (e) { reject(e); return; }
        t.oncomplete = function () { resolve(out && out.result !== undefined ? out.result : out); };
        t.onerror = function () { reject(t.error); };
        t.onabort = function () { reject(t.error); };
      });
    });
  }

  const DB = {};

  DB.init = async function () {
    try {
      await openDB();
      fallback = false;
    } catch (e) {
      console.warn('[assetbox] IndexedDB 不可用，降级 localStorage：', e && e.message);
      fallback = true;
      try {
        localStorage.setItem('__ab_probe', '1');
        localStorage.removeItem('__ab_probe');
      } catch (e2) {
        lsBroken = true;
        console.warn('[assetbox] localStorage 亦不可用，本次会话数据仅保存在内存中');
      }
    }
    return !fallback;
  };

  DB.isFallback = function () { return fallback; };
  DB.isMemoryOnly = function () { return fallback && lsBroken; };

  DB.all = async function (store) {
    if (fallback) return lsGet(store);
    try {
      const db = await openDB();
      return await new Promise(function (resolve, reject) {
        const t = db.transaction(store, 'readonly');
        const req = t.objectStore(store).getAll();
        req.onsuccess = function () { resolve(req.result || []); };
        req.onerror = function () { reject(req.error); };
      });
    } catch (e) {
      console.warn('read fail, fallback', store, e);
      return lsGet(store);
    }
  };

  DB.put = async function (store, value) {
    if (fallback) {
      const arr = lsGet(store);
      const key = store === 'settings' ? 'key' : 'id';
      const i = arr.findIndex(function (x) { return x[key] === value[key]; });
      if (i >= 0) arr[i] = value; else arr.push(value);
      lsSet(store, arr);
      return value;
    }
    try {
      return await tx(store, 'readwrite', function (st) { return st.put(value); });
    } catch (e) {
      console.warn('write fail', store, e);
      throw e;
    }
  };

  DB.bulkPut = async function (store, list) {
    if (!list || !list.length) return;
    if (fallback) {
      const arr = lsGet(store);
      const key = store === 'settings' ? 'key' : 'id';
      list.forEach(function (v) {
        const i = arr.findIndex(function (x) { return x[key] === v[key]; });
        if (i >= 0) arr[i] = v; else arr.push(v);
      });
      lsSet(store, arr);
      return;
    }
    const db = await openDB();
    await new Promise(function (resolve, reject) {
      const t = db.transaction(store, 'readwrite');
      const st = t.objectStore(store);
      list.forEach(function (v) { st.put(v); });
      t.oncomplete = resolve;
      t.onerror = function () { reject(t.error); };
      t.onabort = function () { reject(t.error); };
    });
  };

  DB.del = async function (store, key) {
    if (fallback) {
      const arr = lsGet(store);
      const k = store === 'settings' ? 'key' : 'id';
      lsSet(store, arr.filter(function (x) { return x[k] !== key; }));
      return;
    }
    const db = await openDB();
    await new Promise(function (resolve, reject) {
      const t = db.transaction(store, 'readwrite');
      t.objectStore(store).delete(key);
      t.oncomplete = resolve;
      t.onerror = function () { reject(t.error); };
    });
  };

  DB.clear = async function (store) {
    if (fallback) { lsSet(store, []); return; }
    const db = await openDB();
    await new Promise(function (resolve, reject) {
      const t = db.transaction(store, 'readwrite');
      t.objectStore(store).clear();
      t.oncomplete = resolve;
      t.onerror = function () { reject(t.error); };
    });
  };

  g.DB = DB;

  /* ================= 业务数据模型 ================= */

  /* 物品状态：内置 6 种可在「分类位置 → 状态」里改名，另可增删自定义状态。
     STATUS 的对象引用被多处缓存，重建时只能清空再填充，不能整体替换。 */
  const STATUS = {};
  const STATUS_DEFAULT = [
    { key: 'inuse', label: '在用', cls: 'pill-ok', builtin: true },
    { key: 'idle', label: '闲置', cls: '', builtin: true },
    { key: 'loaned', label: '借出', cls: 'pill-warn', builtin: true },
    { key: 'expired', label: '已过期', cls: 'pill-danger', builtin: true, auto: true },
    { key: 'sold', label: '已出售', cls: 'pill-pri', builtin: true },
    { key: 'discarded', label: '已丢弃', cls: '', builtin: true }
  ];
  STATUS_DEFAULT.forEach(function (s) {
    STATUS[s.key] = { label: s.label, cls: s.cls, builtin: true, auto: !!s.auto };
  });

  const DEFAULTS = {
    theme: 'auto',
    lockEnabled: false,
    pinHash: '',
    pinSalt: '',
    warrantyNoticeDays: 30,
    idleMonths: 12,
    stocktakeCycleDays: 90,
    backupCycleDays: 30,
    lastBackupAt: '',
    sortMode: 'updated_desc',
    quickCats: [],
    quickLocs: [],
    // 外观皮肤（与深浅色 theme 正交）
    skinPreset: 'default',
    skinAccent: '#2f6bff',
    skinFrom: '#2f6bff',
    skinTo: '#a341ff',
    bgSource: 'color',
    bgStyle: 'gradient',
    bgColor: '#f3eef9',
    bgImage: '',
    surfaceAlpha: 0.86,
    wishCats: [],
    // WebDAV 云备份
    davUrl: '',
    davUser: '',
    davPass: '',
    davDir: '单机记物',
    lastCloudBackupAt: '',
    seeded: false
  };

  // 三类可维护节点（分类 / 位置 / 购买渠道）共用同一套树形管理逻辑
  const NODE_KIND = {
    cat: { store: 'categories', field: 'categoryId', label: '分类', empty: '未分类', prefix: 'c' },
    loc: { store: 'locations', field: 'locationId', label: '存放位置', empty: '未指定', prefix: 'l' },
    chan: { store: 'channels', field: 'channelId', label: '购买渠道', empty: '未记录', prefix: 'ch' }
  };

  const Store = {
    items: [],
    wishes: [],
    categories: [],
    locations: [],
    channels: [],
    tags: [],
    images: [],
    stocktakes: [],
    settings: Object.assign({}, DEFAULTS),
    STATUS: STATUS,
    statusList: [],
    _urlCache: new Map(),

    async init() {
      const [items, wishes, categories, locations, channels, tags, images, stocktakes, settings] = await Promise.all([
        DB.all('items'), DB.all('wishes'), DB.all('categories'), DB.all('locations'), DB.all('channels'),
        DB.all('tags'), DB.all('images'), DB.all('stocktakes'), DB.all('settings')
      ]);
      this.items = items || [];
      this.wishes = wishes || [];
      this.categories = categories || [];
      this.locations = locations || [];
      this.channels = channels || [];
      this.tags = tags || [];
      this.images = images || [];
      this.stocktakes = stocktakes || [];
      const s = Object.assign({}, DEFAULTS);
      (settings || []).forEach(function (r) { s[r.key] = r.value; });
      this.settings = s;
      this._rebuildStatus();
      if (!s.seeded) await this.seed();
      if (!this.channels.length) await this.seedChannels();
      return this;
    },

    /* ---- 物品状态（内置 + 自定义） ---- */
    _rebuildStatus() {
      const saved = this.settings.statusList;
      const list = (Array.isArray(saved) && saved.length ? saved : STATUS_DEFAULT).map(function (x) {
        return { key: x.key, label: x.label, cls: x.cls || '', builtin: !!x.builtin, auto: !!x.auto };
      });
      STATUS_DEFAULT.forEach(function (d) {
        if (!list.some(function (x) { return x.key === d.key; })) list.push(Object.assign({}, d));
      });
      this.statusList = list;
      Object.keys(STATUS).forEach(function (k) { delete STATUS[k]; });
      list.forEach(function (x) {
        STATUS[x.key] = { label: x.label, cls: x.cls || '', builtin: !!x.builtin, auto: !!x.auto };
      });
      return list;
    },

    async saveStatusList(list) {
      this.settings.statusList = list;
      await DB.put('settings', { key: 'statusList', value: list });
      return this._rebuildStatus();
    },

    statusLabel(key) {
      return (STATUS[key] || {}).label || key || '—';
    },

    /* 展示用状态：过了到期日、且用户没手动指定过状态 → 自动视为「已过期」 */
    displayStatus(item) {
      if (!item) return 'inuse';
      const s = item.status || 'inuse';
      if (item.statusLocked) return s;
      if (s === 'sold' || s === 'discarded' || s === 'expired') return s;
      if (U.itemExpired(item)) return 'expired';
      return s;
    },

    async seedChannels() {
      const names = ['淘宝', '京东', '拼多多', '天猫', '抖音', '闲鱼', '线下门店', '其他'];
      const chans = names.map(function (n, i) {
        return { id: U.uid('ch'), name: n, parentId: '', sort: i };
      });
      this.channels = chans;
      await DB.bulkPut('channels', chans);
      return chans;
    },

    async seed() {
      const mk = function (name, parentId, sort, icon) {
        return { id: U.uid('c'), name: name, parentId: parentId || '', sort: sort || 0, icon: icon || '' };
      };
      const seedCats = [
        ['电子产品', '💻'], ['家具', '🛋️'], ['衣物', '👕'], ['工具', '🔧'], ['收藏品', '🏺'], ['其他', '📦']
      ];
      const cats = seedCats.map(function (c, i) { return mk(c[0], '', i, c[1]); });
      const loc = { id: U.uid('l'), name: '家', parentId: '', sort: 0 };
      const locs = [loc, { id: U.uid('l'), name: '卧室', parentId: loc.id, sort: 0 }, { id: U.uid('l'), name: '客厅', parentId: loc.id, sort: 1 }, { id: U.uid('l'), name: '书房', parentId: loc.id, sort: 2 }];
      const tagNames = ['贵重', '保修中', '闲置', '常用'];
      const tags = tagNames.map(function (n, i) { return { id: U.uid('t'), name: n, sort: i }; });
      this.categories = cats; this.locations = locs; this.tags = tags;
      await DB.bulkPut('categories', cats);
      await DB.bulkPut('locations', locs);
      await DB.bulkPut('tags', tags);
      await this.set('seeded', true);
    },

    /* ---- 设置 ---- */
    get(key) { return this.settings[key]; },
    async set(key, value) {
      this.settings[key] = value;
      await DB.put('settings', { key: key, value: value });
      return value;
    },

    /* ---- 物品 ---- */
    activeItems() { return this.items.filter(function (i) { return !i.deleted; }); },
    deletedItems() { return this.items.filter(function (i) { return i.deleted; }); },
    heldItems() { return this.items.filter(function (i) { return U.isHeld(i); }); },
    getItem(id) { return this.items.find(function (i) { return i.id === id; }) || null; },

    async saveItem(item) {
      const now = U.nowISO();
      let rec = this.getItem(item.id);
      if (!rec) {
        rec = Object.assign({
          id: U.uid('i'), name: '', categoryId: '', locationId: '', channelId: '',
          purchaseDate: '', startUseDate: '', expireDate: '',
          payMode: 'full', installMonths: 0,
          price: 0, qty: 1, note: '', tags: [], status: 'inuse', statusLocked: false, statusSince: now,
          warrantyEnd: '', valueMode: 'none', currentValue: '', depRate: 0, depUnit: 'year',
          insurance: null, loans: [], maintenances: [], disposals: [],
          deleted: false, createdAt: now, updatedAt: now
        }, item);
        this.items.push(rec);
      } else {
        if (item.status && item.status !== rec.status) { rec.statusSince = now; if (item.status === 'inuse') rec.loanedOut = null; }
        Object.assign(rec, item);
        rec.updatedAt = now;
      }
      await DB.put('items', JSON.parse(JSON.stringify(rec)));
      return rec;
    },

    async softDelete(id) {
      const rec = this.getItem(id);
      if (!rec) return;
      rec.deleted = true; rec.deletedAt = U.nowISO(); rec.updatedAt = rec.deletedAt;
      await DB.put('items', JSON.parse(JSON.stringify(rec)));
    },

    async restore(id) {
      const rec = this.getItem(id);
      if (!rec) return;
      rec.deleted = false; delete rec.deletedAt; rec.updatedAt = U.nowISO();
      await DB.put('items', JSON.parse(JSON.stringify(rec)));
    },

    async purge(id) {
      const imgs = this.images.filter(function (x) { return x.itemId === id; });
      for (const im of imgs) { await DB.del('images', im.id); }
      this.images = this.images.filter(function (x) { return x.itemId !== id; });
      await DB.del('items', id);
      this.items = this.items.filter(function (x) { return x.id !== id; });
    },

    async purgeAllDeleted() {
      const list = this.deletedItems().slice();
      for (const it of list) await this.purge(it.id);
      return list.length;
    },

    /* ---- 图片 ---- */
    imagesOf(ownerId) {
      return this.images.filter(function (x) { return x.itemId === ownerId || x.ownerId === ownerId; });
    },

    async addImages(ownerId, files, kind) {
      const out = [];
      for (const f of files) {
        if (!/^image\//.test(f.type)) continue;
        let data = await U.compressImage(f);
        if (typeof data === 'string') data = U.dataURLToBlob(data);
        const rec = { id: U.uid('m'), name: f.name || 'photo.jpg', type: 'image/jpeg', data: data, createdAt: U.nowISO() };
        if (kind === 'wish') { rec.ownerId = ownerId; rec.owner = 'wish'; } else { rec.itemId = ownerId; rec.owner = 'item'; }
        if (DB.isFallback()) rec.data = await U.blobToDataURL(data);
        await DB.put('images', rec);
        this.images.push(rec);
        out.push(rec);
      }
      return out;
    },

    async removeImage(id) {
      await DB.del('images', id);
      const url = this._urlCache.get(id);
      if (url) { URL.revokeObjectURL(url); this._urlCache.delete(id); }
      this.images = this.images.filter(function (x) { return x.id !== id; });
    },

    imageURL(id) {
      if (this._urlCache.has(id)) return this._urlCache.get(id);
      const rec = this.images.find(function (x) { return x.id === id; });
      if (!rec || !rec.data) return '';
      let url;
      if (typeof rec.data === 'string') url = rec.data;
      else url = URL.createObjectURL(rec.data);
      this._urlCache.set(id, url);
      return url;
    },

    thumbOf(item) {
      const imgs = this.imagesOf(item.id);
      return imgs.length ? this.imageURL(imgs[0].id) : '';
    },

    /* ---- 分类 / 位置 ---- */
    childrenOf(list, parentId) {
      const pid = parentId || '';
      return list.filter(function (x) { return (x.parentId || '') === pid; })
        .sort(function (a, b) { return (a.sort || 0) - (b.sort || 0) || String(a.name).localeCompare(String(b.name), 'zh'); });
    },

    descendantsOf(list, id) {
      const out = [];
      const walk = (pid) => {
        this.childrenOf(list, pid).forEach(function (c) { out.push(c); walk(c.id); });
      };
      walk(id);
      return out;
    },

    pathOf(list, id, sep) {
      sep = sep === undefined ? ' / ' : sep;
      const parts = [];
      let cur = list.find(function (x) { return x.id === id; });
      let guard = 0;
      while (cur && guard < 12) {
        parts.unshift(cur.name);
        cur = cur.parentId ? list.find(function (x) { return x.id === cur.parentId; }) : null;
        guard++;
      }
      return parts.join(sep);
    },

    catName(id) { return this.pathOf(this.categories, id) || '未分类'; },
    locName(id) { return this.pathOf(this.locations, id) || '未指定'; },
    channelName(id) { return this.pathOf(this.channels, id) || '未记录'; },

    kindMeta(kind) { return NODE_KIND[kind] || NODE_KIND.cat; },
    nodeList(kind) { return this[this.kindMeta(kind).store] || []; },

    async saveNode(kind, node) {
      const meta = this.kindMeta(kind);
      const list = this.nodeList(kind);
      let rec = node.id ? list.find(function (x) { return x.id === node.id; }) : null;
      if (!rec) {
        rec = { id: U.uid(meta.prefix), name: node.name, parentId: node.parentId || '', sort: list.length, icon: node.icon || '' };
        list.push(rec);
      } else {
        rec.name = node.name;
        rec.parentId = node.parentId || '';
        if (node.icon !== undefined) rec.icon = node.icon || '';
      }
      await DB.put(meta.store, rec);
      return rec;
    },

    /* 取节点图标：自身没有则沿父级链向上找（子分类默认继承父分类图标） */
    nodeIcon(kind, id) {
      if (!id) return '';
      const list = this.nodeList(kind);
      let cur = list.find(function (x) { return x.id === id; });
      let guard = 0;
      while (cur && guard < 12) {
        if (cur.icon) return cur.icon;
        const pid = cur.parentId;
        cur = pid ? list.find(function (x) { return x.id === pid; }) : null;
        guard++;
      }
      return '';
    },

    catIcon(id) { return this.nodeIcon('cat', id); },

    async deleteNode(kind, id) {
      const meta = this.kindMeta(kind);
      const list = this.nodeList(kind);
      const ids = [id].concat(this.descendantsOf(list, id).map(function (x) { return x.id; }));
      for (const x of ids) await DB.del(meta.store, x);
      this[meta.store] = list.filter(function (x) { return ids.indexOf(x.id) < 0; });
      // 解绑引用
      for (const it of this.items) {
        if (ids.indexOf(it[meta.field]) >= 0) {
          it[meta.field] = '';
          await DB.put('items', JSON.parse(JSON.stringify(it)));
        }
      }
      return ids.length;
    },

    countInNode(kind, id) {
      const meta = this.kindMeta(kind);
      const list = this.nodeList(kind);
      const ids = [id].concat(this.descendantsOf(list, id).map(function (x) { return x.id; }));
      return this.heldItems().filter(function (i) { return ids.indexOf(i[meta.field]) >= 0; }).length;
    },

    /* ---- 标签 ---- */
    async addTag(name) {
      name = String(name || '').trim();
      if (!name) return null;
      const exist = this.tags.find(function (t) { return t.name === name; });
      if (exist) return exist;
      const rec = { id: U.uid('t'), name: name, sort: this.tags.length };
      this.tags.push(rec);
      await DB.put('tags', rec);
      return rec;
    },
    async deleteTag(id) {
      await DB.del('tags', id);
      this.tags = this.tags.filter(function (x) { return x.id !== id; });
      for (const it of this.items) {
        if (it.tags && it.tags.indexOf(id) >= 0) {
          it.tags = it.tags.filter(function (x) { return x !== id; });
          await DB.put('items', JSON.parse(JSON.stringify(it)));
        }
      }
    },
    tagName(id) {
      const t = this.tags.find(function (x) { return x.id === id; });
      return t ? t.name : '';
    },

    /* ---- 盘点 ---- */
    async saveStocktake(rec) {
      let r = this.stocktakes.find(function (x) { return x.id === rec.id; });
      if (!r) { r = rec; this.stocktakes.push(r); }
      else Object.assign(r, rec);
      await DB.put('stocktakes', JSON.parse(JSON.stringify(r)));
      return r;
    },
    async deleteStocktake(id) {
      await DB.del('stocktakes', id);
      this.stocktakes = this.stocktakes.filter(function (x) { return x.id !== id; });
    },
    lastStocktake() {
      const list = this.stocktakes.slice().sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
      return list[0] || null;
    },

    /* ---- 统计 ---- */
    stats() {
      const held = this.heldItems();
      let purchase = 0, current = 0, realized = 0, soldCost = 0, qty = 0;
      let dailyCost = 0, daysSum = 0, daysCount = 0, noDate = 0, byUsage = 0;
      held.forEach(function (i) {
        purchase += U.itemPurchaseTotal(i);
        current += U.itemCurrentTotal(i);
        qty += U.itemQty(i);
        // 按次数计费的物品没有「每天」口径，不计入今日成本
        if (i.valueMode === 'usage') { byUsage++; return; }
        const d = U.usageDays(i);
        if (d > 0) {
          dailyCost += U.itemDailyCost(i);   // 净成本 ÷ 天数（在册物品通常无处置收入）
          daysSum += d;
          daysCount++;
        } else if (U.itemPurchaseTotal(i) > 0) {
          noDate++;
        }
      });
      this.items.forEach(function (i) {
        if (i.deleted) return;
        (i.disposals || []).forEach(function (d) { realized += U.num(d.price); });
        if (i.status === 'sold' || i.status === 'discarded') {
          if (i.status === 'sold') soldCost += U.itemPurchaseTotal(i);
        }
      });
      return {
        count: held.length, qty: qty, purchase: purchase, current: current,
        depreciation: purchase - current, realized: realized, soldCost: soldCost,
        deleted: this.deletedItems().length,
        dailyCost: dailyCost, avgDays: daysCount ? daysSum / daysCount : 0,
        daysSum: daysSum, daysCount: daysCount, noDate: noDate, byUsage: byUsage,
        // 今天这一天，每件在册物品摊薄成本之和
        todayCost: dailyCost
      };
    },

    /* ---- 心愿 ---- */
    WISH_CATS_DEFAULT: ['数码', '旅行', '家居', '礼物', '体验', '其他'],

    wishCats() {
      const c = this.settings.wishCats;
      return Array.isArray(c) && c.length ? c : this.WISH_CATS_DEFAULT.slice();
    },

    async addWishCat(name) {
      const list = this.wishCats().slice();
      if (list.indexOf(name) >= 0) return list;
      list.push(name);
      await this.set('wishCats', list);
      return list;
    },

    getWish(id) { return this.wishes.find(function (w) { return w.id === id; }); },

    async saveWish(wish) {
      const now = U.nowISO();
      let rec = wish.id ? this.getWish(wish.id) : null;
      if (!rec) {
        rec = Object.assign({
          id: U.uid('w'), name: '', target: 0, saved: 0, category: '其他',
          wantDate: '', link: '', reason: '', status: 'active',
          createdAt: now, updatedAt: now, doneAt: ''
        }, wish);
        this.wishes.push(rec);
      } else {
        Object.assign(rec, wish);
        rec.updatedAt = now;
      }
      rec.target = Math.max(0, U.num(rec.target));
      rec.saved = Math.max(0, U.num(rec.saved));
      // 状态自动流转：攒够即达成，改小金额或减钱则回落
      if (rec.status !== 'dropped') {
        if (rec.target > 0 && rec.saved >= rec.target) {
          if (rec.status !== 'done') { rec.status = 'done'; rec.doneAt = now; }
        } else if (rec.status === 'done') {
          rec.status = 'active'; rec.doneAt = '';
        }
      }
      await DB.put('wishes', JSON.parse(JSON.stringify(rec)));
      return rec;
    },

    async deleteWish(id) {
      const imgs = this.images.filter(function (x) { return x.ownerId === id; });
      for (const im of imgs) await this.removeImage(im.id);
      await DB.del('wishes', id);
      this.wishes = this.wishes.filter(function (x) { return x.id !== id; });
    },

    sortWishes(list) {
      const src = list || this.wishes;
      const rank = { active: 0, done: 1, dropped: 2 };
      return src.slice().sort(function (a, b) {
        const r = (rank[a.status] || 0) - (rank[b.status] || 0);
        if (r) return r;
        return String(b.createdAt).localeCompare(String(a.createdAt));
      });
    },

    wishProgress(w) {
      const t = U.num(w.target);
      return t > 0 ? Math.min(1, U.num(w.saved) / t) : 0;
    },

    wishStats() {
      const list = this.wishes.filter(function (w) { return w.status !== 'dropped'; });
      let target = 0, saved = 0, done = 0;
      list.forEach(function (w) {
        target += U.num(w.target);
        saved += U.num(w.saved);
        if (w.status === 'done') done++;
      });
      return {
        total: list.length, active: list.length - done, done: done,
        target: target, saved: saved, remaining: Math.max(0, target - saved)
      };
    },

    /* ---- 导出 / 导入 ---- */
    async exportJSON(withImages) {
      const images = [];
      if (withImages) {
        for (const im of this.images) {
          let durl = '';
          try {
            durl = typeof im.data === 'string' ? im.data : await U.blobToDataURL(im.data);
          } catch (e) { durl = ''; }
          if (durl) images.push({ id: im.id, itemId: im.itemId, ownerId: im.ownerId, name: im.name, type: im.type, dataURL: durl });
        }
      }
      return {
        app: 'assetbox', version: 3, exportedAt: U.nowISO(),
        data: {
          items: this.items, wishes: this.wishes, categories: this.categories, locations: this.locations,
          channels: this.channels, tags: this.tags, stocktakes: this.stocktakes,
          settings: this.settings, images: images
        }
      };
    },

    csvEscape(v) {
      const s = v == null ? '' : String(v);
      return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    },

    exportCSV() {
      const head = ['名称', '分类', '购买渠道', '存放位置', '标签', '状态', '数量', '商品原价(单价)', '商品原价合计', '费用明细', '购买金额', '付款方式', '分期月份', '每月分期', '购买日期', '开始使用日期', '到期时间', '使用天数', '已用次数', '预计总次数', '日均/次均成本', '当前估值(单价)', '当前总值', '折旧方式', '保修截止', '保险公司', '保单号', '备注'];
      const rows = [head];
      const self = this;
      this.activeItems().forEach(function (i) {
        rows.push([
          i.name, self.catName(i.categoryId), self.channelName(i.channelId), self.locName(i.locationId),
          (i.tags || []).map(function (t) { return self.tagName(t); }).filter(Boolean).join('|'),
          self.statusLabel(self.displayStatus(i)),
          U.itemQty(i), U.num(i.price).toFixed(2), U.itemPriceTotal(i).toFixed(2),
          (i.fees || []).map(function (f) { return (f.name || '费用') + ':' + U.num(f.amount).toFixed(2); }).join('|'),
          U.itemPurchaseTotal(i).toFixed(2),
          U.itemPayText(i),
          U.itemPayMode(i) === 'installment' ? U.itemInstMonths(i) : '',
          U.itemInstMonthly(i) ? U.itemInstMonthly(i).toFixed(2) : '',
          i.purchaseDate || '', U.usageStart(i) || '', U.itemExpireAt(i) || '', U.usageDays(i) || '',
          i.valueMode === 'usage' ? U.itemUsedCount(i) : '', i.valueMode === 'usage' ? U.itemTotalCount(i) : '',
          U.itemDailyCost(i) ? U.itemDailyCost(i).toFixed(2) : '',
          U.itemUnitValue(i).toFixed(2), U.itemCurrentTotal(i).toFixed(2),
          i.valueMode === 'auto' ? ('线性折旧 ' + U.num(i.depRate) + '%/' + U.depUnitLabel(i))
            : i.valueMode === 'usage' ? ('按使用次数 ' + U.itemUsedCount(i) + '/' + U.itemTotalCount(i))
              : (i.valueMode === 'manual' ? '手动估值' : '按购买价'),
          i.warrantyEnd || '',
          i.insurance ? (i.insurance.company || '') : '', i.insurance ? (i.insurance.policyNo || '') : '',
          (i.note || '').replace(/\r?\n/g, ' ')
        ]);
      });
      const csv = rows.map(function (r) { return r.map(self.csvEscape).join(','); }).join('\r\n');
      return '\ufeff' + csv;
    },

    async importJSON(obj, mode) {
      const data = obj && obj.data ? obj.data : obj;
      if (!data || !Array.isArray(data.items)) throw new Error('文件格式不正确');
      const summary = { items: 0, images: 0 };
      if (mode === 'replace') {
        for (const s of ['items', 'wishes', 'categories', 'locations', 'channels', 'tags', 'images', 'stocktakes']) await DB.clear(s);
        this.items = []; this.wishes = []; this.categories = []; this.locations = []; this.channels = [];
        this.tags = []; this.images = []; this.stocktakes = [];
      }
      const putAll = async (store, list, target) => {
        if (!Array.isArray(list) || !list.length) return;
        const map = new Map(target.map(function (x) { return [x.id, x]; }));
        list.forEach(function (x) { map.set(x.id, Object.assign(map.get(x.id) || {}, x)); });
        const merged = Array.from(map.values());
        target.length = 0; merged.forEach(function (x) { target.push(x); });
        await DB.bulkPut(store, list);
      };
      await putAll('categories', data.categories, this.categories);
      await putAll('locations', data.locations, this.locations);
      await putAll('channels', data.channels, this.channels);
      await putAll('tags', data.tags, this.tags);
      await putAll('stocktakes', data.stocktakes, this.stocktakes);
      await putAll('items', data.items, this.items);
      await putAll('wishes', data.wishes, this.wishes);
      summary.items = (data.items || []).length;
      summary.wishes = (data.wishes || []).length;
      if (Array.isArray(data.images)) {
        for (const im of data.images) {
          if (!im.dataURL) continue;
          const rec = { id: im.id, itemId: im.itemId, ownerId: im.ownerId, owner: im.ownerId ? 'wish' : 'item', name: im.name, type: im.type || 'image/jpeg', data: null, createdAt: U.nowISO() };
          const blob = U.dataURLToBlob(im.dataURL);
          rec.data = DB.isFallback() ? im.dataURL : blob;
          await DB.put('images', rec);
          const idx = this.images.findIndex(function (x) { return x.id === rec.id; });
          if (idx >= 0) this.images[idx] = rec; else this.images.push(rec);
          summary.images++;
        }
      }
      if (mode === 'replace' && data.settings) {
        const keep = { lockEnabled: this.settings.lockEnabled, pinHash: this.settings.pinHash, pinSalt: this.settings.pinSalt, theme: this.settings.theme };
        for (const k in data.settings) { await this.set(k, data.settings[k]); }
        for (const k in keep) await this.set(k, keep[k]);
      }
      return summary;
    }
  };

  g.Store = Store;
})(window);
