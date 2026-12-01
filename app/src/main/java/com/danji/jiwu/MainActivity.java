package com.danji.jiwu;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashMap;
import java.util.Iterator;

/**
 * 单机记物 · Android 壳
 *
 * 网页放在 assets/www 下。为了让 IndexedDB / localStorage 拿到正常的 origin，
 * 这里用伪域名 https://danji.local/ 加载，所有请求由 shouldInterceptRequest
 * 从 assets 应答（和鸿蒙那边的做法一致）。
 */
public class MainActivity extends Activity {

    private static final String HOST = "danji.local";
    private static final String START_URL = "https://" + HOST + "/index.html";
    private static final int REQ_FILE = 1001;

    private WebView web;
    private ValueCallback<Uri[]> fileCallback;
    private boolean darkTheme = false;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        web = new WebView(this);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        // 必须开：否则 WebView 忽略 <meta viewport> 的 width=device-width，
        // 用 980dp 的宽视口排版 —— 页面只露出右边一块、左边内容全被裁掉（且双指可缩放）
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setTextZoom(100);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        // 深色由网页自己实现（跟随系统），关掉 WebView 的强制反色，
        // 否则原生下拉弹层、图片会被二次处理，出现「浅色页面 + 深色菜单」
        if (Build.VERSION.SDK_INT >= 33) {
            s.setAlgorithmicDarkeningAllowed(false);
        } else if (Build.VERSION.SDK_INT >= 29) {
            s.setForceDark(WebSettings.FORCE_DARK_OFF);
        }

        web.setBackgroundColor(Color.parseColor(isSystemDark() ? "#0F1216" : "#F4F6FA"));
        web.addJavascriptInterface(new Bridge(), "AndroidBridge");
        web.addJavascriptInterface(new HttpBridge(), "NativeHTTP");
        web.setWebViewClient(new ShellClient());
        web.setWebChromeClient(new ShellChrome());
        web.setDownloadListener(this::onWebDownload);

        applyImmersive();
        applyStatusBar(isSystemDark());
        web.loadUrl(START_URL);
    }

    /* ---------------- 沉浸式 + 系统深色 ---------------- */

    /** 内容延伸到状态栏 / 导航栏下面，网页用安全区留白（env(safe-area-inset-*) + 原生注入的 --sat/--sab） */
    private void applyImmersive() {
        Window w = getWindow();
        w.setStatusBarColor(Color.TRANSPARENT);
        w.setNavigationBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= 30) {
            Api30.edgeToEdge(this);
        } else {
            w.getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
    }

    private boolean isSystemDark() {
        int mode = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        return mode == Configuration.UI_MODE_NIGHT_YES;
    }

    /** 系统主题变化 → 通知网页切换（网页只在「自动」模式时响应） */
    private void pushSystemTheme(boolean dark) {
        if (web == null) return;
        try {
            web.evaluateJavascript("window.__djSystemTheme&&window.__djSystemTheme(" + dark + ")", null);
        } catch (Exception ignore) {
        }
    }

    private int dimenPx(String name) {
        int id = getResources().getIdentifier(name, "dimen", "android");
        return id > 0 ? getResources().getDimensionPixelSize(id) : 0;
    }

    /** 把系统栏高度交给网页做安全区（WebView 的 env() 在部分机型不可靠） */
    private void pushInsets() {
        if (web == null) return;
        int top = 0;
        int bottom = 0;
        if (Build.VERSION.SDK_INT >= 30) {
            int[] bars = Api30.systemBars(this);
            top = bars[0];
            bottom = bars[1];
        }
        if (top <= 0) top = dimenPx("status_bar_height");
        if (bottom <= 0) bottom = dimenPx("navigation_bar_height");
        // getInsets / getDimensionPixelSize 拿到的是**物理像素**，而网页的 --sat/--sab 是 CSS px(=dp)。
        // 不换算的话，3x 屏上 24dp 的状态栏会被当成 72px，顶栏凭空多出一大块空白。
        float density = getResources().getDisplayMetrics().density;
        if (density <= 0f) density = 1f;
        final int t = Math.max(0, Math.round(top / density));
        final int b = Math.max(0, Math.round(bottom / density));
        try {
            web.evaluateJavascript("window.djApplyInsets&&window.djApplyInsets(" + t + "," + b + ")", null);
        } catch (Exception ignore) {
        }
    }

    /** API 30 才有的类放在内部类里，避免低版本机型校验主类时加载不到 */
    @android.annotation.TargetApi(30)
    private static class Api30 {
        static void edgeToEdge(Activity a) {
            a.getWindow().setDecorFitsSystemWindows(false);
        }

        static void lightBars(Activity a, boolean dark) {
            Window w = a.getWindow();
            WindowInsetsController c = w.getInsetsController();
            if (c == null) return;
            int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                    | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            c.setSystemBarsAppearance(dark ? 0 : mask, mask);
        }

        static int[] systemBars(Activity a) {
            try {
                android.view.WindowInsets insets = a.getWindow().getDecorView().getRootWindowInsets();
                if (insets == null) return new int[]{0, 0};
                android.graphics.Insets bars = insets.getInsets(android.view.WindowInsets.Type.systemBars());
                return new int[]{bars.top, bars.bottom};
            } catch (Exception e) {
                return new int[]{0, 0};
            }
        }
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        boolean dark = isSystemDark();
        applyStatusBar(dark);
        web.setBackgroundColor(Color.parseColor(dark ? "#0F1216" : "#F4F6FA"));
        pushSystemTheme(dark);
        pushInsets();
    }

    /* ---------------- 资源拦截：assets/www → https://danji.local ---------------- */

    private class ShellClient extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (uri == null || !HOST.equals(uri.getHost())) return null;

            String path = uri.getPath();
            if (path == null || path.isEmpty() || "/".equals(path)) path = "/index.html";
            String assetPath = "www" + path;

            try {
                InputStream in = getAssets().open(assetPath);
                return new WebResourceResponse(mimeOf(assetPath), "utf-8", 200, "OK",
                        new HashMap<String, String>(), in);
            } catch (IOException e) {
                try {
                    return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found",
                            new HashMap<String, String>(),
                            new ByteArrayInputStream("404".getBytes()));
                } catch (Exception ignore) {
                    return null;
                }
            }
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (uri != null && HOST.equals(uri.getHost())) return false;
            // 外部链接交给系统浏览器（心愿里的购买链接）
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, uri));
            } catch (Exception ignore) {
            }
            return true;
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            pushInsets();
            final boolean sysDark = isSystemDark();
            view.evaluateJavascript(
                    "window.__djSystemTheme&&window.__djSystemTheme(" + sysDark + ");"
                            + "document.documentElement.getAttribute('data-theme')", value -> {
                        darkTheme = "\"dark\"".equals(value);
                        applyStatusBar(darkTheme);
                    });
        }
    }

    private static String mimeOf(String path) {
        String p = path.toLowerCase();
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".js")) return "application/javascript";
        if (p.endsWith(".json") || p.endsWith(".webmanifest")) return "application/json";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".ico")) return "image/x-icon";
        if (p.endsWith(".woff2")) return "font/woff2";
        return "application/octet-stream";
    }

    /* ---------------- 文件选择（物品 / 心愿配图） ---------------- */

    private class ShellChrome extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                         FileChooserParams params) {
            if (fileCallback != null) {
                fileCallback.onReceiveValue(null);
            }
            fileCallback = callback;

            Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("image/*");
            if (params != null && params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) {
                intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            }
            try {
                startActivityForResult(Intent.createChooser(intent, "选择图片"), REQ_FILE);
            } catch (Exception e) {
                fileCallback = null;
                return false;
            }
            return true;
        }

        @Override
        public boolean onConsoleMessage(ConsoleMessage msg) {
            return true;
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_FILE) {
            if (fileCallback == null) return;
            Uri[] result = null;
            if (resultCode == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    int n = data.getClipData().getItemCount();
                    result = new Uri[n];
                    for (int i = 0; i < n; i++) {
                        result[i] = data.getClipData().getItemAt(i).getUri();
                    }
                } else if (data.getData() != null) {
                    result = new Uri[]{data.getData()};
                }
            }
            fileCallback.onReceiveValue(result);
            fileCallback = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    /* ---------------- 导出文件（JSON 备份 / CSV） ---------------- */

    private void onWebDownload(String url, String userAgent, String disposition,
                              String mime, long size) {
        // blob: / data: 链接 WebView 拿不到，实际导出走 AndroidBridge.saveFile
    }

    private class Bridge {
        /** 网页传 base64，落到系统「下载/单机记物」目录 */
        @JavascriptInterface
        public void saveFile(final String name, final String base64, final String mime) {
            runOnUiThread(() -> {
                String safeName = name == null || name.isEmpty() ? "export.json" : name;
                String safeMime = mime == null || mime.isEmpty() ? "application/octet-stream" : mime;
                try {
                    if (base64 == null) throw new IllegalArgumentException("文件内容为空");
                    byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
                    if (Build.VERSION.SDK_INT >= 29) {
                        ContentValues cv = new ContentValues();
                        cv.put(MediaStore.MediaColumns.DISPLAY_NAME, safeName);
                        cv.put(MediaStore.MediaColumns.MIME_TYPE, safeMime);
                        cv.put(MediaStore.MediaColumns.RELATIVE_PATH, "Download/单机记物");
                        Uri uri = getContentResolver()
                                .insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
                        if (uri == null) throw new IOException("无法创建下载文件");
                        OutputStream os = getContentResolver().openOutputStream(uri);
                        if (os == null) throw new IOException("无法写入下载文件");
                        os.write(bytes);
                        os.close();
                        toast("已保存到「下载 / 单机记物」：" + safeName);
                    } else {
                        File base = getExternalFilesDir(null);
                        if (base == null) base = getFilesDir();
                        File dir = new File(base, "export");
                        if (!dir.exists() && !dir.mkdirs()) throw new IOException("无法创建目录");
                        File f = new File(dir, safeName);
                        FileOutputStream fo = new FileOutputStream(f);
                        fo.write(bytes);
                        fo.close();
                        toast("已保存：" + f.getAbsolutePath());
                    }
                } catch (Exception e) {
                    toast("保存失败：" + e.getMessage());
                }
            });
        }

        /** 网页切换深浅色时同步状态栏 */
        @JavascriptInterface
        public void setDark(final boolean dark) {
            runOnUiThread(() -> applyStatusBar(dark));
        }

        /** 系统当前是否深色：WebView 的 prefers-color-scheme 不可靠，网页直接问这里 */
        @JavascriptInterface
        public boolean systemDark() {
            return isSystemDark();
        }

        @JavascriptInterface
        public void toastMsg(final String msg) {
            runOnUiThread(() -> toast(msg));
        }
    }

    private void toast(String msg) {
        Toast.makeText(this, msg, Toast.LENGTH_LONG).show();
    }

    private void applyStatusBar(boolean dark) {
        darkTheme = dark;
        Window w = getWindow();
        View decor = w.getDecorView();
        if (Build.VERSION.SDK_INT >= 30) {
            Api30.lightBars(this, dark);
            return;
        }
        int flags = decor.getSystemUiVisibility()
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION;
        if (Build.VERSION.SDK_INT >= 23) {
            flags = dark ? (flags & ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR)
                    : (flags | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
        }
        if (Build.VERSION.SDK_INT >= 26) {
            flags = dark ? (flags & ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR)
                    : (flags | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        }
        decor.setSystemUiVisibility(flags);
    }

    /* ---------------- WebDAV：原生 HTTP 通道（绕开浏览器跨域限制） ---------------- */

    // HttpURLConnection 只认这几个方法；MKCOL / PROPFIND 之类要走原始 Socket
    private static final java.util.Set<String> STD_METHODS = new java.util.HashSet<>(
            java.util.Arrays.asList("GET", "POST", "PUT", "DELETE", "HEAD", "OPTIONS", "TRACE"));

    private class HttpBridge {
        @JavascriptInterface
        public void request(final String id, final String method, final String url,
                            final String headersJson, final String body) {
            new Thread(() -> {
                Object[] res;
                try {
                    java.util.Map<String, String> hs = new java.util.HashMap<>();
                    if (headersJson != null && !headersJson.isEmpty()) {
                        JSONObject obj = new JSONObject(headersJson);
                        Iterator<String> it = obj.keys();
                        while (it.hasNext()) {
                            String k = it.next();
                            hs.put(k, obj.optString(k));
                        }
                    }
                    String um = method == null ? "GET" : method.toUpperCase();
                    boolean std = STD_METHODS.contains(um);
                    res = std ? stdRequest(um, url, hs, body) : rawRequest(um, url, hs, body);
                    // 标准方法失败（代理、HTTP/2 等）时，换原始 Socket 再试一次；
                    // 非标准方法只能走 Socket，HttpURLConnection 不认 MKCOL
                    if (std && ((Integer) res[0]) == 0 && res[2] != null) {
                        Object[] alt = rawRequest(um, url, hs, body);
                        boolean altOk = ((Integer) alt[0]) != 0 || alt[2] == null;
                        res = altOk ? alt
                                : new Object[]{0, "", res[2] + " ｜ 备用通道 " + alt[2]};
                    }
                } catch (Exception e) {
                    res = new Object[]{0, "", e.getMessage() == null ? e.toString() : e.getMessage()};
                }
                final int st = (Integer) res[0];
                final String rp = (String) res[1];
                final String er = (String) res[2];
                if (web == null) return;
                web.post(() -> {
                    if (web == null) return;
                    web.evaluateJavascript("window.__nativeHttpDone(" + jsStr(id) + "," + st + ","
                            + jsStr(rp) + "," + jsStr(er) + ")", null);
                });
            }).start();
        }
    }

    /** 标准方法：交给 HttpURLConnection */
    private Object[] stdRequest(String method, String url,
                                java.util.Map<String, String> headers, String body) {
        int status = 0;
        String text = "";
        String err = null;
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(url).openConnection();
            byte[] data = (body == null || body.isEmpty()) ? null : body.getBytes("UTF-8");
            // setDoOutput 会把默认方法改成 POST，所以先设它再设真实方法
            if (data != null) conn.setDoOutput(true);
            conn.setRequestMethod(method);
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(20000);
            conn.setUseCaches(false);
            conn.setRequestProperty("Accept-Encoding", "identity");
            for (java.util.Map.Entry<String, String> e : headers.entrySet()) {
                conn.setRequestProperty(e.getKey(), e.getValue());
            }
            if (data != null) {
                conn.setFixedLengthStreamingMode(data.length);
                OutputStream os = conn.getOutputStream();
                os.write(data);
                os.flush();
                os.close();
            }
            status = conn.getResponseCode();
            InputStream is = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
            if (is != null) {
                ByteArrayOutputStream bos = new ByteArrayOutputStream();
                byte[] buf = new byte[8192];
                int n;
                while ((n = is.read(buf)) > 0) bos.write(buf, 0, n);
                is.close();
                text = new String(bos.toByteArray(), "UTF-8");
            }
        } catch (Exception e) {
            err = e.getMessage() == null ? e.toString() : e.getMessage();
        } finally {
            if (conn != null) conn.disconnect();
        }
        return new Object[]{status, text, err};
    }

    /** 非标准方法（MKCOL 等）：手写 HTTP/1.1 报文，走 Socket / SSLSocket */
    private Object[] rawRequest(String method, String url,
                                java.util.Map<String, String> headers, String body) {
        int status = 0;
        String text = "";
        String err = null;
        java.net.Socket socket = null;
        try {
            java.net.URL u = new URL(url);
            String scheme = u.getProtocol().toLowerCase();
            String host = u.getHost();
            boolean secure = "https".equals(scheme);
            int port = u.getPort() > 0 ? u.getPort() : (secure ? 443 : 80);
            String path = u.getFile();
            if (path == null || path.isEmpty()) path = "/";

            if (secure) {
                socket = javax.net.ssl.SSLSocketFactory.getDefault().createSocket();
            } else {
                socket = new java.net.Socket();
            }
            socket.connect(new java.net.InetSocketAddress(host, port), 8000);
            socket.setSoTimeout(20000);

            boolean defaultPort = (secure && port == 443) || (!secure && port == 80);
            StringBuilder sb = new StringBuilder();
            sb.append(method).append(' ').append(path).append(" HTTP/1.1\r\n");
            sb.append("Host: ").append(host);
            if (!defaultPort) sb.append(':').append(port);
            sb.append("\r\n");
            boolean hasLen = false;
            for (java.util.Map.Entry<String, String> e : headers.entrySet()) {
                String k = e.getKey();
                if (k == null || "Host".equalsIgnoreCase(k)) continue;
                if ("Content-Length".equalsIgnoreCase(k)) hasLen = true;
                sb.append(k).append(": ").append(e.getValue() == null ? "" : e.getValue()).append("\r\n");
            }
            byte[] data = (body == null || body.isEmpty()) ? new byte[0] : body.getBytes("UTF-8");
            if (!hasLen) sb.append("Content-Length: ").append(data.length).append("\r\n");
            sb.append("Accept-Encoding: identity\r\n");
            sb.append("Connection: close\r\n\r\n");

            OutputStream os = socket.getOutputStream();
            os.write(sb.toString().getBytes("UTF-8"));
            if (data.length > 0) os.write(data);
            os.flush();

            InputStream is = socket.getInputStream();
            String statusLine = readLine(is);
            if (statusLine != null) {
                String[] parts = statusLine.split(" ");
                if (parts.length >= 2) {
                    try { status = Integer.parseInt(parts[1].trim()); } catch (Exception ignore) { }
                }
            }
            java.util.Map<String, String> lower = new java.util.HashMap<>();
            String line;
            while ((line = readLine(is)) != null && !line.isEmpty()) {
                int i = line.indexOf(':');
                if (i > 0) lower.put(line.substring(0, i).trim().toLowerCase(), line.substring(i + 1).trim());
            }
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            int n;
            while ((n = is.read(buf)) > 0) bos.write(buf, 0, n);
            byte[] raw = bos.toByteArray();
            String te = lower.get("transfer-encoding");
            if (te != null && te.toLowerCase().contains("chunked")) raw = dechunk(raw);
            text = new String(raw, "UTF-8");
        } catch (Exception e) {
            err = e.getMessage() == null ? e.toString() : e.getMessage();
        } finally {
            if (socket != null) {
                try { socket.close(); } catch (Exception ignore) { }
            }
        }
        return new Object[]{status, text, err};
    }

    private static String readLine(InputStream is) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        int c;
        while ((c = is.read()) != -1) {
            if (c == '\n') break;
            if (c != '\r') b.write(c);
        }
        if (c == -1 && b.size() == 0) return null;
        return new String(b.toByteArray(), "UTF-8");
    }

    /** 去掉 chunked 编码的分块头 */
    private static byte[] dechunk(byte[] in) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        int i = 0;
        while (i < in.length) {
            int j = i;
            while (j < in.length && in[j] != '\r') j++;
            String sizeLine = new String(in, i, j - i, java.nio.charset.StandardCharsets.UTF_8).trim();
            int semi = sizeLine.indexOf(';');
            if (semi >= 0) sizeLine = sizeLine.substring(0, semi);
            int size;
            try {
                size = Integer.parseInt(sizeLine, 16);
            } catch (Exception e) {
                break;
            }
            if (size == 0) break;
            int start = j + 2;
            if (start + size > in.length) size = in.length - start;
            if (size <= 0) break;
            out.write(in, start, size);
            i = start + size + 2;
        }
        return out.toByteArray();
    }

    // 安全地把任意字符串塞进 JS 字符串字面量
    private static String jsStr(String s) {
        if (s == null) return "null";
        StringBuilder sb = new StringBuilder("\"");
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '"') sb.append("\\\"");
            else if (c == '\\') sb.append("\\\\");
            else if (c == '\n') sb.append("\\n");
            else if (c == '\r') sb.append("\\r");
            else if (c == '\t') sb.append("\\t");
            else if (c < 0x20) sb.append(String.format("\\u%04x", (int) c));
            else sb.append(c);
        }
        return sb.append('"').toString();
    }

    /* ---------------- 返回键 ---------------- */

    @Override
    public void onBackPressed() {
        if (web == null) {
            super.onBackPressed();
            return;
        }
        // 交给网页判断：先关弹窗，再退页面层级，都处理不了才退出应用
        web.evaluateJavascript("(window.__djBack ? window.__djBack() : false)", value -> {
            if (!"true".equals(value)) finish();
        });
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    @Override
    protected void onPause() {
        if (web != null) web.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            web.setWebChromeClient(null);
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}
