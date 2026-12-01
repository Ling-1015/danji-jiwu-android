/* ===== 通用工具 ===== */
(function (g) {
  'use strict';
  const U = {};

  U.uid = function (p) {
    return (p || '') + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  };

  U.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  U.num = function (v, def) {
    const n = parseFloat(v);
    return isNaN(n) ? (def === undefined ? 0 : def) : n;
  };

  U.money = function (n) {
    const v = Number(n) || 0;
    return v.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  U.moneyBrief = function (n) {
    const v = Math.abs(Number(n) || 0);
    if (v >= 1e8) return (v / 1e8).toFixed(2) + ' 亿';
    if (v >= 1e4) return (v / 1e4).toFixed(v >= 1e5 ? 0 : 1) + ' 万';
    return U.money(n);
  };

  U.pad = function (n) { return n < 10 ? '0' + n : '' + n; };

  U.todayISO = function () {
    const d = new Date();
    return d.getFullYear() + '-' + U.pad(d.getMonth() + 1) + '-' + U.pad(d.getDate());
  };

  U.nowISO = function () { return new Date().toISOString(); };

  /* 备份文件名时间戳（本地时间）：2026-11-05_22-38-18
     冒号在多数 WebDAV / Windows 服务上是非法字符，这里用短横线代替。 */
  U.stamp = function (d) {
    d = d || new Date();
    return d.getFullYear() + '-' + U.pad(d.getMonth() + 1) + '-' + U.pad(d.getDate()) +
      '_' + U.pad(d.getHours()) + '-' + U.pad(d.getMinutes()) + '-' + U.pad(d.getSeconds());
  };

  U.fmtDate = function (iso) {
    if (!iso) return '—';
    return String(iso).slice(0, 10).replace(/-/g, '/');
  };

  U.fmtDateTime = function (iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso).slice(0, 16).replace('T', ' ');
    return U.fmtDate(d.toISOString()) + ' ' + U.pad(d.getHours()) + ':' + U.pad(d.getMinutes());
  };

  U.daysFromToday = function (iso) {
    if (!iso) return null;
    const d = new Date(String(iso).slice(0, 10) + 'T00:00:00');
    if (isNaN(d.getTime())) return null;
    const t = new Date(); t.setHours(0, 0, 0, 0);
    return Math.round((d - t) / 86400000);
  };

  U.monthsBetween = function (fromISO, toDate) {
    if (!fromISO) return 0;
    const a = new Date(String(fromISO).slice(0, 10) + 'T00:00:00');
    if (isNaN(a.getTime())) return 0;
    const b = toDate || new Date();
    let m = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
    if (b.getDate() < a.getDate()) m -= 1;
    return Math.max(0, m);
  };

  // 折旧时间单位：天 / 月 / 年（月按 30.44 天、年按 365 天折算，保证按天精确计息）
  U.DEP_UNITS = {
    day: { label: '天', per: 1 },
    month: { label: '月', per: 30.44 },
    year: { label: '年', per: 365 }
  };

  // 开始使用日：优先「开始使用日期」，留空则回退「购买日期」
  U.usageStart = function (item) {
    if (!item) return '';
    return item.startUseDate || item.purchaseDate || '';
  };

  // 已使用天数（含当天）；已处置的物品冻结在处置日，过了到期日也冻结在到期日，
  // 都不再随时间增长——日均成本才不会无限摊薄。
  U.usageDays = function (item, at) {
    const s = U.usageStart(item);
    if (!s) return 0;
    const a = new Date(String(s).slice(0, 10) + 'T00:00:00');
    if (isNaN(a.getTime())) return 0;
    let b;
    if (at) b = new Date(at);
    else {
      const end = U.itemCostEndAt(item);
      b = end ? new Date(end + 'T00:00:00') : new Date();
    }
    if (isNaN(b.getTime())) b = new Date();
    const d0 = new Date(a.getFullYear(), a.getMonth(), a.getDate());
    const d1 = new Date(b.getFullYear(), b.getMonth(), b.getDate());
    const diff = Math.round((d1 - d0) / 86400000);
    if (diff < 0) return 0;
    return diff + 1;
  };

  U.usageMonths = function (item) {
    const d = U.usageDays(item);
    return d ? d / U.DEP_UNITS.month.per : 0;
  };

  // 已使用时长（按折旧单位换算出的数量）
  U.usageUnits = function (item) {
    const days = U.usageDays(item);
    if (!days) return 0;
    const u = U.DEP_UNITS[item && item.depUnit] || U.DEP_UNITS.year;
    return days / u.per;
  };

  U.depUnitLabel = function (item) {
    return (U.DEP_UNITS[item && item.depUnit] || U.DEP_UNITS.year).label;
  };

  // 当前估值：manual=手动填写 / auto=线性折旧（按天/月/年）/ usage=按使用次数 / none=按购买单价
  U.itemUnitValue = function (item) {
    if (!item) return 0;
    const price = U.num(item.price);
    if (item.valueMode === 'manual') {
      const v = parseFloat(item.currentValue);
      return isNaN(v) ? price : v;
    }
    if (item.valueMode === 'auto') {
      const rate = U.num(item.depRate);
      if (!rate) return price;
      const units = U.usageUnits(item);
      return Math.max(0, price * (1 - (rate / 100) * units));
    }
    if (item.valueMode === 'usage') {
      const total = U.itemTotalCount(item);
      if (!total) return price;
      const left = Math.max(0, total - U.itemUsedCount(item));
      return price * (left / total);
    }
    // 按购买价：用含费用明细的实际购入金额均摊到每件
    // （否则「国补/折扣」等负费用会让当前估值反而高于购入金额）
    const q = U.itemQty(item);
    const pt = U.itemPurchaseTotal(item);
    return q > 0 ? pt / q : pt;
  };

  U.itemQty = function (item) { return Math.max(0, U.num(item.qty, 1) || 0); };

  U.itemCurrentTotal = function (item) { return U.itemUnitValue(item) * U.itemQty(item); };

  // 商品原价合计 = 单价 × 数量
  U.itemPriceTotal = function (item) { return U.num(item.price) * U.itemQty(item); };

  // 费用明细合计（正数=手续费等支出，负数=国补/折扣等减免）
  U.itemFeeTotal = function (item) {
    return ((item && item.fees) || []).reduce(function (s, f) { return s + U.num(f && f.amount); }, 0);
  };

  // 购买金额 = 商品原价合计 + 费用明细合计
  U.itemPurchaseTotal = function (item) { return U.itemPriceTotal(item) + U.itemFeeTotal(item); };

  // 按使用次数：已用次数 / 预计总次数
  U.itemUsedCount = function (item) { return Math.max(0, U.num(item && item.usedCount)); };
  U.itemTotalCount = function (item) { return Math.max(0, U.num(item && item.totalCount)); };

  // 成本分母：按次数模式用「已用次数」，其余用「已使用天数」
  U.itemCostBasis = function (item) {
    return (item && item.valueMode === 'usage') ? U.itemUsedCount(item) : U.usageDays(item);
  };

  // 成本口径的名称与单位，供界面文案使用
  U.itemCostUnit = function (item) {
    return (item && item.valueMode === 'usage') ? { name: '次均成本', unit: '次' } : { name: '日均成本', unit: '天' };
  };

  // 处置收入合计（出售 / 赠送的成交金额）
  U.itemDisposalIncome = function (item) {
    return ((item && item.disposals) || []).reduce(function (s, d) { return s + U.num(d && d.price); }, 0);
  };

  // 维护支出合计（维修 / 保养 / 清洁 / 换配件）
  U.itemMaintenanceCost = function (item) {
    return ((item && item.maintenances) || []).reduce(function (s, m) { return s + U.num(m && m.cost); }, 0);
  };

  // 净成本 = 购入金额 + 维护支出 - 处置收入；卖价高于总支出时按 0 计，不出现负成本
  U.itemNetCost = function (item) {
    return Math.max(0, U.itemPurchaseTotal(item) + U.itemMaintenanceCost(item) - U.itemDisposalIncome(item));
  };

  // 最后一次处置日期（ISO 日期串），没有则为空
  U.itemDisposedAt = function (item) {
    let last = '';
    ((item && item.disposals) || []).forEach(function (d) {
      const v = String((d && d.date) || '').slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(v) && v > last) last = v;
    });
    return last;
  };

  // 摊薄成本 = 净成本 ÷ 成本分母（按次数模式用已用次数，其余用使用天数）
  U.itemDailyCost = function (item) {
    const basis = U.itemCostBasis(item);
    if (!basis) return 0;
    return U.itemNetCost(item) / basis;
  };

  /* ---- 到期时间（选填）：过了到期日不再往后摊薄 ---- */
  U.itemExpireAt = function (item) {
    const v = String((item && item.expireDate) || '').slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
  };

  // 摊薄截止日：处置日与到期日取更早的那个；两者都在未来则返回空（按今天算）
  U.itemCostEndAt = function (item) {
    const today = U.todayISO();
    let best = '';
    [U.itemExpireAt(item), U.itemDisposedAt(item)].forEach(function (v) {
      if (!v || v > today) return;
      if (!best || v < best) best = v;
    });
    return best;
  };

  // 是否已过到期日
  U.itemExpired = function (item) {
    const iso = U.itemExpireAt(item);
    if (!iso) return false;
    const d = U.daysFromToday(iso);
    return d !== null && d < 0;
  };

  /* 到期提示：{ days, text, cls, expired, date }
     days > 0 还剩 / = 0 今天到期 / < 0 已过期 */
  U.expireInfo = function (item, warnDays) {
    const iso = U.itemExpireAt(item);
    if (!iso) return null;
    const days = U.daysFromToday(iso);
    if (days === null) return null;
    const warn = U.num(warnDays, 30);
    if (days < 0) return { days: days, text: '已过期 ' + Math.abs(days) + ' 天', cls: 'pill-danger', expired: true, date: iso };
    if (days === 0) return { days: 0, text: '今天到期', cls: 'pill-warn', expired: false, date: iso };
    return { days: days, text: '还剩 ' + days + ' 天到期', cls: days <= warn ? 'pill-warn' : 'pill-ok', expired: false, date: iso };
  };

  /* ---- 付款方式：全款 / 分期 ---- */
  U.itemPayMode = function (item) { return (item && item.payMode === 'installment') ? 'installment' : 'full'; };
  U.itemInstMonths = function (item) { return Math.max(0, Math.round(U.num(item && item.installMonths))); };

  // 每月分期金额 = 购买金额 ÷ 分期月份
  U.itemInstMonthly = function (item) {
    if (U.itemPayMode(item) !== 'installment') return 0;
    const m = U.itemInstMonths(item);
    if (!m) return 0;
    return U.itemPurchaseTotal(item) / m;
  };

  // 付款方式文案
  U.itemPayText = function (item) {
    if (U.itemPayMode(item) !== 'installment') return '全款';
    const m = U.itemInstMonths(item);
    return m ? '分期 ' + m + ' 个月' : '分期';
  };

  // 是否计入在册资产（已出售/已丢弃/已删除不计）
  U.isHeld = function (item) {
    return !item.deleted && item.status !== 'sold' && item.status !== 'discarded';
  };

  U.download = function (filename, content, mime) {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mime || 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  };

  U.readFileAsText = function (file) {
    return new Promise(function (res, rej) {
      const r = new FileReader();
      r.onload = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
      r.readAsText(file);
    });
  };

  U.readFileAsDataURL = function (file) {
    return new Promise(function (res, rej) {
      const r = new FileReader();
      r.onload = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
      r.readAsDataURL(file);
    });
  };

  U.dataURLToBlob = function (durl) {
    const parts = String(durl).split(',');
    const mime = (parts[0].match(/:(.*?);/) || [])[1] || 'image/jpeg';
    const bin = atob(parts[1] || '');
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  };

  U.blobToDataURL = function (blob) {
    return new Promise(function (res, rej) {
      const r = new FileReader();
      r.onload = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
      r.readAsDataURL(blob);
    });
  };

  // 图片压缩：长边限制，降低本地存储压力
  U.compressImage = function (file, maxSide, quality) {
    maxSide = maxSide || 1400; quality = quality || 0.82;
    return new Promise(function (resolve) {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = function () {
        let w = img.naturalWidth, h = img.naturalHeight;
        const scale = Math.min(1, maxSide / Math.max(w, h));
        w = Math.round(w * scale); h = Math.round(h * scale);
        const cv = document.createElement('canvas');
        cv.width = w; cv.height = h;
        const ctx = cv.getContext ? cv.getContext('2d') : null;
        if (!ctx) { URL.revokeObjectURL(url); resolve(file); return; }
        ctx.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        cv.toBlob(function (b) { resolve(b || file); }, 'image/jpeg', quality);
      };
      img.onerror = function () { URL.revokeObjectURL(url); resolve(file); };
      img.src = url;
    });
  };

  // PIN 散列：优先 WebCrypto，file:// 等非安全上下文自动降级
  function fallbackHash(str) {
    let h1 = 0x811c9dc5, h2 = 0x1000193;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      h1 = (h1 ^ c) >>> 0; h1 = (h1 * 0x01000193) >>> 0;
      h2 = (h2 + c * (i + 7)) >>> 0; h2 = (h2 * 31) >>> 0;
    }
    return 'f1:' + h1.toString(16) + h2.toString(16);
  }

  U.hashPin = async function (pin, salt) {
    const raw = String(salt) + '|' + String(pin);
    try {
      if (g.crypto && g.crypto.subtle && g.isSecureContext) {
        const buf = await g.crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
        return 's1:' + Array.from(new Uint8Array(buf)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
      }
    } catch (e) { /* 降级 */ }
    return fallbackHash(raw);
  };

  U.debounce = function (fn, wait) {
    let t = null;
    return function () {
      const args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, wait);
    };
  };

  U.sortBy = function (arr, key, desc) {
    return arr.slice().sort(function (a, b) {
      const x = a[key], y = b[key];
      if (x === y) return 0;
      const r = (x == null ? '' : x) > (y == null ? '' : y) ? 1 : -1;
      return desc ? -r : r;
    });
  };

  U.diffFields = function (a, b) { return JSON.stringify(a) !== JSON.stringify(b); };

  /* ---- 颜色工具（主题计算用） ---- */
  U.hexToRgb = function (hex) {
    let h = String(hex || '').replace('#', '').trim();
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return { r: 47, g: 107, b: 255 };
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
  };

  U.rgbToHex = function (r, g, b) {
    const h = function (v) { return Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'); };
    return '#' + h(r) + h(g) + h(b);
  };

  // 按比例混合两色，t=0 取 a，t=1 取 b
  U.mixHex = function (a, b, t) {
    const x = U.hexToRgb(a), y = U.hexToRgb(b), k = Math.max(0, Math.min(1, t == null ? 0.5 : t));
    return U.rgbToHex(x.r + (y.r - x.r) * k, x.g + (y.g - x.g) * k, x.b + (y.b - x.b) * k);
  };

  U.hexA = function (hex, alpha) {
    const c = U.hexToRgb(hex);
    return 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + (alpha == null ? 1 : alpha) + ')';
  };

  U.isDarkHex = function (hex) {
    const c = U.hexToRgb(hex);
    return (c.r * 299 + c.g * 587 + c.b * 114) / 1000 < 130;
  };

  g.U = U;
})(window);
