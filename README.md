# 单机记物 · Android 版

纯原生 WebView 壳，网页资源全在 `app/src/main/assets/www/`，不联网、不申请任何权限。
所有数据（IndexedDB）保存在 App 私有目录，卸载才清除。

## 三条出包路线，任选一条

### 方式一：Android Studio（最省事，需一台电脑）

1. 安装 [Android Studio](https://developer.android.com/studio)（自带 JDK 与 SDK，建议 Koala 2024.1.1 或更新）
2. 解压 `单机记物-Android-工程.zip`，`File → Open`，选中解压出来的目录（含 `settings.gradle.kts` 的那一层）
3. 等 Gradle 同步完（首次会按 `gradle/wrapper/gradle-wrapper.properties` 自动下载 Gradle 8.7 + AGP，约 3~5 分钟）
4. `Build → Build Bundle(s) / APK(s) → Build APK(s)`
5. 产物在 `app/build/outputs/apk/release/app-release.apk`，拷到手机安装即可

> **版本要求**：AGP 8.5.2 → 必须 Gradle **8.7+**、JDK **17**、`compileSdk 34`。工程已内置
> `gradle/wrapper/gradle-wrapper.properties` 锁定 Gradle 8.7，AS 打开会自动下载，不用手动选版本。
> 只有命令行 `./gradlew` 才需要 `gradle-wrapper.jar`；如果执意走命令行，先在本机装 Gradle 8.7+ 执行一次
> `gradle wrapper` 把 `gradlew` + jar 补齐（或直接用 `gradle assembleRelease` 跳过 wrapper）。

### 方式二：GitHub Actions 云构建（电脑上什么都不用装）

1. 新建一个 GitHub 仓库，把 `android/` **目录里的内容**推到仓库根
2. 推送后自动触发 `.github/workflows/build-apk.yml`
3. 打开仓库的 `Actions` 页，等 3 分钟左右，下载 `DanjiJiwu-apk` 压缩包，里面就是 APK

也可以在 `Actions` 页手动点 `Run workflow`。

### 方式三：命令行

```bash
cd android
gradle assembleRelease        # 需要本机 JDK 17 + Android SDK 34 + Gradle 8.7+
# 产物：app/build/outputs/apk/release/app-release.apk
```

> **这个 zip 不能拿去 ToApp 之类的「在线打包」网站**。那些服务要么让你传 ZIP 当网站（本工程根目录没有
> `index.html`，找不到入口），要么用 `file://` 加载页面（浏览器在 `file://` 下禁用 IndexedDB，App 打开会白屏 /
> 存不了数据）。走在线打包请选「输入网址」，填线上站点：
> `https://danji-jiwu.app.workbuddy.host/`

## 改了网页之后

网页版位于仓库的 `web/`，是唯一源码，改完执行一次同步（在仓库根目录）：

```bash
bash scripts/sync-android.sh
```

它会把 `index.html / css / js / icons / manifest.webmanifest / sw.js` 复制到
`android/app/src/main/assets/www/`，然后重新构建即可。

## 技术说明

| 项 | 做法 |
|---|---|
| 页面加载 | `https://danji.local/` 伪域名 + `shouldInterceptRequest` 从 assets 应答。用真实 origin 而不是 `file://`，否则 IndexedDB / localStorage 会被浏览器禁用 |
| 数据持久化 | IndexedDB（库名 `assetbox`），存 App 私有目录，重启不丢 |
| 图片上传 | `onShowFileChooser` → 系统相册/文件选择器（SAF，无需存储权限） |
| 导出备份 | 网页经 `AndroidBridge.saveFile(name, base64, mime)` 传给原生，写入 `下载/单机记物/`（Android 10+ 免权限） |
| 深色模式 | 网页 `matchMedia` 跟随系统；切换时通过 `AndroidBridge.setDark()` 同步状态栏配色 |
| 返回键 | 详情页 → 列表页 → 概览页 → 退出 |
| 外部链接 | 心愿里的购买链接交给系统浏览器打开 |

## 签名

当前 `release` 用 debug 签名，方便直接安装和自用。
如果要长期分发或上架，请生成自己的 keystore，把 `app/build.gradle.kts` 里的
`signingConfig = signingConfigs.getByName("debug")` 换成自己的 `signingConfigs`。
