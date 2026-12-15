# 轻衡健康 (VitalLite)

个人轻量级日常饮食、饮水、睡眠与运动监控应用（适配 Android / iPhone / 桌面浏览器，支持 PWA 离线使用与 Capacitor 原生打包）。

## 客户端下载（GitHub Release）

- **Release 发布页**：https://github.com/akunzaizher/health/releases/latest
- **Android APK（已签名，直接安装）**：https://github.com/akunzaizher/health/releases/latest/download/VitalLite-Health-Android.apk
- **iOS IPA（未签名，支持 AltStore / SideStore / TrollStore 自签安装）**：https://github.com/akunzaizher/health/releases/latest/download/VitalLite-Health-iOS.ipa

## 核心功能
- **维持健康 · 五国最新官方标准**：支持中国、美国、英国、日本、韩国；切换国家自动同步当地时区、用餐时段、官方 BMI 区间、每日参考热量/营养素/饮水与睡眠标准。
- **9 套独立架构 × 12 套精选配色 × 6 种文字风格**：架构、配色（8 浅色 + 4 全新纯净深色）与字体（默认跟随手机系统 + 5 种可选）均可独立自由搭配。
- **全球模糊食品搜索 + 优化多餐连续添加**：内置中/美/英/日/韩常用食品与包装零食库并支持模糊容错搜索，可一键在线检索全球 Open Food Facts 数据库；支持早餐、午餐、晚餐、宵夜（含月度宵夜次数与热量建议）、零食连续添加与漏餐补录。
- **自定义多模态 AI 识图与五国官方指南医学 Skill**：支持自定义添加与切换多模态大模型（OpenAI 兼容 / Google Gemini / Anthropic Claude），内置按用户所选国家（中/美/日/韩/英）实时切换的官方最新健康指南与权威医学知识 Skill（`src/ai/skills/national-health-guidelines.SKILL.md` 及 `src/ai/skills/guidelines/{cn,us,jp,kr,gb}.SKILL.md`，参考 `FreedomIntelligence/OpenClaw-Medical-Skills`、`mims-harvard/ToolUniverse`、`awslabs/hcls-agent-skills`、`AI-in-Health/MedLLMsPracticalGuide`、`huifer/WellAlly-health`），支持拍餐食、拍零食匹配成分表、直扫成分表并推荐克重，以及拍照识别饮水量自动填写。
- **睡眠监控与趋势复盘**：记录入睡/起床时间自动算时长、质量评分与国家标准达标状态，配合 7 日睡眠图、月度宵夜统计、14 日体重均值与 28 日打卡图。
- **纯净本地数据**：默认每日全零起步，支持 JSON 备份与导入恢复。

## 运行与构建

```bash
npm install
npm run dev
npm test
npm run build
```

## Android / iOS 原生硬件后台计步打包（Capacitor）

项目已内置 `BackgroundPedometer` 原生硬件计步插件，支持在**退出到后台、锁屏、甚至彻底关闭应用后持续通过硬件协处理器计步**，重新打开应用自动补齐期间全部步数：

- **Android**：`Sensor.TYPE_STEP_COUNTER` 硬件计步协处理器 + `FOREGROUND_SERVICE_HEALTH` 健康前台服务 + 开机/跨日恢复广播（位于 `android/app/src/main/java/com/vitallite/health/pedometer/`）。
- **iOS**：Apple CoreMotion `CMPedometer` 硬件协处理器，自动拉取近 7 天硬件步数并实时推送（位于 `ios/App/App/Pedometer/BackgroundPedometerPlugin.swift`）。

```bash
# 构建前端并同步到 android/ 与 ios/ 原生工程
npm run cap:sync

# 在 Android Studio 中打开并打包 APK（需 Android Studio + JDK 17/21）
npm run cap:android

# 在 Xcode 中打开并打包 iOS App（需 macOS + Xcode 15+）
npm run cap:ios
```
