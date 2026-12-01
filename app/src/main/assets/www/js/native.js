/**
 * 原生壳适配（浏览器中为空实现）
 * - ArkBridge   ：鸿蒙 ArkWeb
 * - AndroidBridge：Android WebView（@JavascriptInterface）
 * 两者都提供 saveFile(name, base64, mime)。原生里 <a download> 不会真的下载文件，
 * 导出统一走系统「另存为 / 下载」。
 */
(function () {
  'use strict';
  var bridge = window.ArkBridge || window.AndroidBridge;
  window.__ASSETBOX_NATIVE__ = !!bridge;

  /* WebDAV 需要原生 HTTP 通道（浏览器 fetch 会被 CORS 拦）。
     安卓由 MainActivity 直接注入 window.NativeHTTP；鸿蒙的 proxy 对象叫 ArkBridge，这里统一转一层。
     这段与下面的「下载落盘」解耦：即使 bridge 缺 saveFile 或 U 还没加载，原生通道也要挂上。 */
  if (bridge && typeof bridge.httpRequest === 'function' && !window.NativeHTTP) {
    window.NativeHTTP = {
      request: function (id, method, url, headers, body) {
        bridge.httpRequest(id, method, url, headers, body);
      }
    };
  }

  if (!bridge || typeof bridge.saveFile !== 'function' || typeof U === 'undefined') return;

  var origDownload = U.download;

  U.download = function (filename, content, mime) {
    try {
      var blob = content instanceof Blob ? content : new Blob([content], { type: mime || 'application/octet-stream' });
      var reader = new FileReader();
      reader.onload = function () {
        var data = String(reader.result || '');
        var comma = data.indexOf(',');
        bridge.saveFile(filename, comma >= 0 ? data.slice(comma + 1) : '', mime || 'application/octet-stream');
      };
      reader.onerror = function () { origDownload(filename, content, mime); };
      reader.readAsDataURL(blob);
    } catch (e) {
      origDownload(filename, content, mime);
    }
  };

  window.__ASSETBOX_NATIVE__ = true;

})();
