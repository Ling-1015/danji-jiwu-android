/* ===== WebDAV 云备份 / 恢复 =====
   三端共用：网页端走 fetch，鸿蒙 / 安卓壳内优先走原生 HTTP 桥（绕过浏览器 CORS）。
   坚果云、Nextcloud 等服务默认不给跨域，浏览器直连会被拦，因此壳内必须用原生通道。

   不依赖 PROPFIND：上传时同目录维护一份 index.json 清单，列出备份用 GET 即可。 */
(function (g) {
  'use strict';

  const WebDAV = g.WebDAV = {};
  const TIMEOUT = 95000; // 原生侧会依次尝试「系统 HTTP 栈 → 原始 Socket」两条通道
  const INDEX_FILE = 'index.json';
  const MAX_KEEP = 30;
  const VER = 'v1.0.22'; // 出现在报错里，用户截图即可确认装的是不是新包

  /* ---------- 原生 HTTP 桥（壳内注入 window.NativeHTTP） ---------- */
  let reqSeq = 0;
  const pending = {};

  g.__nativeHttpDone = function (id, status, body, err) {
    const p = pending[id];
    if (!p) return;
    delete pending[id];
    clearTimeout(p.timer);
    if (err) p.reject(new Error(err));
    else p.resolve({ status: status | 0, body: body || '' });
  };

  function nativeRequest(method, url, headers, body) {
    return new Promise(function (resolve, reject) {
      const id = 'r' + (++reqSeq);
      const timer = setTimeout(function () {
        if (pending[id]) { delete pending[id]; reject(new Error('请求超时，请检查网络或 WebDAV 地址')); }
      }, TIMEOUT);
      pending[id] = { resolve: resolve, reject: reject, timer: timer };
      try {
        g.NativeHTTP.request(id, method, url, JSON.stringify(headers || {}), body == null ? '' : String(body));
      } catch (e) {
        delete pending[id];
        clearTimeout(timer);
        reject(new Error('原生网络请求失败：' + e.message));
      }
    });
  }

  WebDAV.hasNative = function () {
    return !!(g.NativeHTTP && typeof g.NativeHTTP.request === 'function');
  };

  /* 环境自检：给设置页显示，用户截图就能定位「是包的问题还是设置的问题」 */
  WebDAV.diag = function () {
    const tags = [];
    if (g.NativeHTTP && typeof g.NativeHTTP.request === 'function') tags.push('NativeHTTP');
    if (g.AndroidBridge) tags.push('AndroidBridge');
    if (g.ArkBridge) tags.push('ArkBridge');
    return {
      native: WebDAV.hasNative(),
      proxy: proxyReady,
      shell: !!(g.AndroidBridge || g.ArkBridge || g.__ASSETBOX_NATIVE__),
      tags: tags
    };
  };

  /* ---------- 站点同源中转 ----------
     浏览器直连 WebDAV 必被拦：预检时服务器回的 Access-Control-Allow-Headers: *
     按 Fetch 规范并不覆盖 Authorization，且多数服务不认 MKCOL。
     站点若部署了 /api/dav，就改由它转发 —— 浏览器只和同源通信，跨域问题消失。
     中转只透传请求，服务端不落盘。 */
  let proxyReady = null;

  WebDAV.probeProxy = function () {
    if (proxyReady !== null) return Promise.resolve(proxyReady);
    if (typeof fetch !== 'function') { proxyReady = false; return Promise.resolve(false); }
    return Promise.resolve()
      .then(function () {
        return fetch('/api/dav/health', { method: 'GET', cache: 'no-store' });
      })
      .then(function (r) {
        if (!r || !r.ok) { proxyReady = false; return false; }
        return r.text().then(function (txt) {
          try {
            const o = JSON.parse(txt || '');
            proxyReady = !!(o && o.ok);
          } catch (e) {
            proxyReady = false;
          }
          return proxyReady;
        });
      })
      .catch(function () {
        proxyReady = false;
        return false;
      });
  };

  function proxyRequest(method, url, headers, body) {
    let auth = '';
    let ctype = '';
    const src = headers || {};
    Object.keys(src).forEach(function (k) {
      const lk = k.toLowerCase();
      if (lk === 'authorization') auth = String(src[k]).replace(/^Basic\s+/i, '');
      else if (lk === 'content-type') ctype = String(src[k]);
    });
    const h = {
      'X-Dav-Url': encodeURIComponent(url),
      'X-Dav-Method': method
    };
    if (auth) h['X-Dav-Auth'] = auth;   // base64 后全是 ASCII，可直接放进头
    if (ctype) h['X-Dav-Content-Type'] = ctype;

    return fetch('/api/dav', {
      method: 'POST',
      headers: h,
      body: body == null ? '' : String(body)
    }).then(function (r) {
      return r.text().then(function (t) { return { status: r.status, body: t }; });
    });
  }

  function directFetch(method, url, headers, body) {
    return fetch(url, { method: method, headers: headers, body: body == null ? undefined : body })
      .then(function (r) {
        return r.text().then(function (t) { return { status: r.status, body: t }; });
      })
      .catch(function (e) {
        throw new Error('浏览器直连失败（' + (e.message || '网络错误') + '）：当前环境没有原生通道，' +
          '站点也没有启用同源中转（/api/dav），只能退回浏览器直连 —— ' +
          '而浏览器直连要求服务器允许跨域且预检放行 Authorization。');
      });
  }

  function send(method, url, headers, body) {
    if (WebDAV.hasNative()) return nativeRequest(method, url, headers, body);
    return WebDAV.probeProxy().then(function (ok) {
      if (ok) {
        return proxyRequest(method, url, headers, body).catch(function (e) {
          throw new Error('同源中转失败：' + (e.message || '网络错误'));
        });
      }
      return directFetch(method, url, headers, body);
    });
  }

  /* ---------- 配置 ---------- */
  function cfg() {
    const s = (g.Store && Store.settings) || {};
    return {
      url: String(s.davUrl || '').trim(),
      user: String(s.davUser || '').trim(),
      pass: String(s.davPass || ''),
      dir: String(s.davDir == null ? '单机记物' : s.davDir).trim()
    };
  }
  WebDAV.cfg = cfg;
  WebDAV.configured = function () { return !!(cfg().url && cfg().user); };

  function b64(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function authHeader(c) {
    return 'Basic ' + b64(c.user + ':' + c.pass);
  }

  function rootUrl(c) {
    let u = c.url.replace(/\s/g, '');
    if (!u) throw new Error('请先填写 WebDAV 地址');
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    return u.replace(/\/+$/, '');
  }

  function dirParts(c) {
    return String(c.dir || '').replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
  }

  function dirUrl(c) {
    return rootUrl(c) + dirParts(c).map(function (p) { return '/' + encodeURIComponent(p); }).join('');
  }

  function fileUrl(c, name) {
    return dirUrl(c) + '/' + encodeURIComponent(name);
  }

  /* ---------- 错误说明 ---------- */
  function explain(status, action) {
    if (status === 401) {
      return '认证失败：用户名或密码不对。坚果云要填「账号邮箱 + 应用密码」（网页版生成的第三方应用密码），不是登录密码';
    }
    if (status === 403) {
      return '服务器拒绝访问（403）。常见原因：① 远程目录不存在且服务器不允许自动创建；' +
        '② 账号对该目录没有写入权限；③ WebDAV 地址路径不对 —— 有些服务需要填成 ' +
        'https://域名/webdav 或 https://域名/dav 这样带路径的形式';
    }
    if (status === 404) {
      return action === 'put'
        ? '远程目录不存在（404）：请检查「远程目录」这一栏，或在网盘里手动建好该文件夹'
        : '文件或地址不存在（404）';
    }
    if (status === 405) return '服务器不支持该操作（405），可能不是标准 WebDAV 服务';
    if (status === 409) return '远程目录不存在（409）：请先在网盘里手动创建「' + (cfg().dir || '目标') + '」文件夹';
    if (status === 507) return '云端空间不足（507）';
    if (status >= 500) return '服务器内部错误：HTTP ' + status;
    return 'HTTP ' + status;
  }

  /* ---------- 目录创建 ----------
     MKCOL 是 WebDAV 扩展方法，HttpURLConnection / @ohos.net.http 不放行，
     壳内由原生桥用原始 Socket 发送；网页端 fetch 可直接发（但会受 CORS 限制）。 */
  async function ensureDir(c) {
    const parts = dirParts(c);
    if (!parts.length) return;
    let acc = rootUrl(c);
    for (let i = 0; i < parts.length; i++) {
      acc += '/' + encodeURIComponent(parts[i]);
      let r;
      try {
        r = await send('MKCOL', acc, { Authorization: authHeader(c) }, null);
      } catch (e) {
        return; // 发不出去就让后面的 PUT 去暴露真实错误
      }
      if (r.status === 200 || r.status === 201) continue;
      if (r.status === 405 || r.status === 301 || r.status === 409) continue; // 已存在 / 父级刚建好
      if (r.status === 401) throw new Error(explain(401));
      if (r.status === 403) throw new Error(explain(403));
      if (r.status === 501) return; // 服务器不支持 MKCOL，交给 PUT 判断
    }
  }

  /* ---------- 清单（index.json） ---------- */
  async function readIndex(c) {
    const r = await send('GET', fileUrl(c, INDEX_FILE), { Authorization: authHeader(c) }, null);
    if (r.status === 401) throw new Error(explain(401));
    if (r.status >= 400) return [];
    try {
      const obj = JSON.parse(r.body);
      return Array.isArray(obj.files) ? obj.files : [];
    } catch (e) {
      return [];
    }
  }

  /* ---------- 目录列举（PROPFIND 兜底） ----------
     清单文件被外部客户端删掉、或上传时清单写失败时，靠它把目录里的备份捞出来。
     坚果云 / Nextcloud / Apache mod_dav 都支持；不支持就静默返回空数组。 */
  const PROPFIND_BODY = '<?xml version="1.0" encoding="utf-8"?>' +
    '<D:propfind xmlns:D="DAV:"><D:prop>' +
    '<D:getcontentlength/><D:getlastmodified/><D:resourcetype/>' +
    '</D:prop></D:propfind>';

  function parsePropfind(xml) {
    const out = [];
    const seen = {};
    String(xml || '').split(/<\/(?:\w+:)?response>/i).forEach(function (block) {
      const m = block.match(/<(?:\w+:)?href[^>]*>([\s\S]*?)<\/(?:\w+:)?href>/i);
      if (!m) return;
      let href = m[1].trim();
      try { href = decodeURIComponent(href); } catch (e) { /* 保持原样 */ }
      const name = href.replace(/\/+$/, '').split('/').pop();
      if (!/^单机记物-.+\.json$/i.test(name) || seen[name]) return;
      seen[name] = 1;
      const lm = block.match(/<(?:\w+:)?getlastmodified[^>]*>([\s\S]*?)<\/(?:\w+:)?getlastmodified>/i);
      const sz = block.match(/<(?:\w+:)?getcontentlength[^>]*>([\s\S]*?)<\/(?:\w+:)?getcontentlength>/i);
      let at = '';
      if (lm) {
        const t = new Date(lm[1].trim());
        if (!isNaN(t.getTime())) at = t.toISOString();
      }
      out.push({ name: name, at: at, size: sz ? (parseInt(sz[1], 10) || 0) : 0 });
    });
    return out;
  }

  async function probeDir(c) {
    try {
      const r = await send('PROPFIND', dirUrl(c), {
        Authorization: authHeader(c),
        Depth: '1',
        'Content-Type': 'application/xml; charset=utf-8'
      }, PROPFIND_BODY);
      if (r.status !== 207 && r.status !== 200) return [];
      return parsePropfind(r.body);
    } catch (e) {
      return [];
    }
  }
  /* 最后一层兜底：v1.0.10 之前备份名是「单机记物-YYYY-MM-DD.json」，按日期倒推 30 天 HEAD 探测。 */
  function shiftDate(days) {
    const d = new Date();
    d.setDate(d.getDate() - days);
    return d.getFullYear() + '-' + U.pad(d.getMonth() + 1) + '-' + U.pad(d.getDate());
  }

  async function probeRecent(c) {
    const out = [];
    for (let i = 0; i < 30; i++) {
      const day = shiftDate(i);
      const name = '单机记物-' + day + '.json';
      const r = await send('HEAD', fileUrl(c, name), { Authorization: authHeader(c) }, null);
      if (r.status === 200) out.push({ name: name, at: day + 'T12:00:00', size: 0 });
    }
    return out;
  }

  async function writeIndex(c, files) {
    const body = JSON.stringify({ app: 'danji-jiwu', updatedAt: U.nowISO(), files: files }, null, 1);
    const r = await send('PUT', fileUrl(c, INDEX_FILE),
      { Authorization: authHeader(c), 'Content-Type': 'application/json; charset=utf-8' }, body);
    return r.status >= 200 && r.status < 300;
  }

  /* ---------- 对外操作 ---------- */
  WebDAV.test = async function () {
    const c = cfg();
    if (!c.url || !c.user) throw new Error('请先填写 WebDAV 地址与账号');
    let r;
    try {
      r = await send('GET', dirUrl(c), { Authorization: authHeader(c) }, null);
    } catch (e) {
      throw new Error('[' + VER + '] 连接失败：' + ((e && e.message) ? e.message : String(e)));
    }
    if (r.status === 401) throw new Error(explain(401));
    if (r.status === 403) throw new Error(explain(403));
    if (r.status >= 500) throw new Error(explain(r.status));
    return { ok: true, dir: dirUrl(c), missing: r.status === 404 };
  };

  WebDAV.backup = async function (onStep) {
    const c = cfg();
    if (!c.url || !c.user) throw new Error('请先填写 WebDAV 地址与账号');

    if (onStep) onStep('正在打包备份…');
    const data = await Store.exportJSON(true);
    const text = JSON.stringify(data);
    const name = '单机记物-' + U.stamp() + '.json';

    if (onStep) onStep('正在检查远程目录…');
    await ensureDir(c);

    if (onStep) onStep('正在上传（' + UI.readableSize(text.length) + '）…');
    const url = fileUrl(c, name);
    const r = await send('PUT', url, {
      Authorization: authHeader(c),
      'Content-Type': 'application/json; charset=utf-8'
    }, text);
    if (r.status < 200 || r.status >= 300) throw new Error('上传失败：' + explain(r.status, 'put'));

    // 更新清单，失败不阻塞（下次上传会补）
    try {
      const files = (await readIndex(c)).filter(function (f) { return f && f.name !== name; });
      files.push({ name: name, at: U.nowISO(), size: text.length });
      files.sort(function (a, b) { return String(b.at || '').localeCompare(String(a.at || '')); });
      await writeIndex(c, files.slice(0, MAX_KEEP));
    } catch (e) { /* 清单不是关键路径 */ }

    await Store.set('lastCloudBackupAt', U.nowISO());
    return { ok: true, name: name, size: text.length, url: url };
  };

  // 列出云端备份（按时间倒序）
  WebDAV.list = async function () {
    const c = cfg();
    if (!c.url || !c.user) throw new Error('请先填写 WebDAV 地址与账号');
    let files = await readIndex(c);
    files = files.filter(function (f) { return f && f.name; });
    if (!files.length) files = await probeDir(c);        // 清单丢了：直接列目录
    if (!files.length) files = await probeRecent(c);      // 老版本按日期探测
    return files.sort(function (a, b) { return String(b.at || '').localeCompare(String(a.at || '')); });
  };

  // 下载并解析指定备份
  WebDAV.download = async function (name) {
    const c = cfg();
    const r = await send('GET', fileUrl(c, name), { Authorization: authHeader(c) }, null);
    if (r.status === 401) throw new Error(explain(401));
    if (r.status >= 400) throw new Error('下载失败：' + explain(r.status, 'get'));
    let obj;
    try {
      obj = JSON.parse(r.body);
    } catch (e) {
      throw new Error('云端文件内容不是合法的备份 JSON');
    }
    if (!obj || !obj.data || !Array.isArray(obj.data.items)) {
      throw new Error('云端文件不是「单机记物」的备份（缺少 items 数据）');
    }
    return obj;
  };
})(window);
