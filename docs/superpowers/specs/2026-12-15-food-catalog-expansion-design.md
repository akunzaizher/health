# 食品库扩充与分片按需加载设计文档

- **日期**：2026-12-15
- **范围**：VitalLite Health 食品库数据扩充（门店精选 / 品牌好物 / 常规食饮）与前端分片加载、离线检索架构改造

---

## 1. 意图与背景

当前食品库共收录 **10,013 条**食品（门店精选 117 家、品牌好物 244 个、常规食饮 632 项，其中满 20 款的仅 24 家门店与 45 个品牌），且全量数据静态打包在单一 JS chunk 中（[vite.config.ts](../../../vite.config.ts) 中 `food-catalog` 块已达 1.35 MB / gzip 416 KB），打开即同步全量进内存、搜索扫全表。

用户希望在**严格坚持真实可核验数据**的前提下，将食品库三个分组大幅扩充：
- **门店精选**：目标扩充至 **1,000 家**（每家在有足量真实商品时至少 **20 款**）
- **品牌好物**：目标扩充至 **1,000 个**（每个在有足量真实商品时至少 **20 款**）
- **常规食饮**：目标扩充至 **1,000 项**

同时解决规模跃升至 **35,000–45,000+ 条**带来的首屏包体积、移动 WebView 内存占用与实时搜索卡顿问题。

---

## 2. 目标、非目标与反目标

### 目标
1. **真实数据优先扩充（国内优先 + 全球真实数据源补足）**：
   - **常规食饮**：准确扩充至 **1,000 项**真实无品牌基础食材、饮品与常见菜肴（《中国食物成分表》+ USDA Foundation / SR Legacy / FNDDS 官方数据）。
   - **品牌好物**：扩充至 **1,000 个**真实食品品牌，优先保留并补齐现有国内品牌，再从 Open Food Facts（中国/亚洲优先，后接全球）与 USDA Branded Foods 筛选高完整度国际真实品牌，每个品牌在有足量真实合规商品时至少收录 **20 款**。
   - **门店精选**：优先保留并补齐现有国内餐饮/茶饮/商超便利店门店，再从 Open Food Facts（全球零售商超/便利店自有品牌）与 USDA（官方连锁餐饮 + 商超自有品牌）收录真实门店；在真实可核验数据上限内尽可能扩充至 **1,000 家**（每家有足量真实商品时至少 **20 款**）。若真实可核验门店不足 1,000 家，**按真实数量如实交付，绝不造假凑数**。
2. **数据质量零退化**：
   - 全部新增数据必须通过与现行全库一致的自动化审计（[audit-food-library.ts](../../../scripts/audit-food-library.ts) 0 报错）：
     - 唯一 ID、唯一归一化中文品名、唯一条码；
     - 100% 合法中文品名（无残留日韩假名/谚文、无明显机翻乱码、无关键字误挂品牌）；
     - 5 大分类、13 细分品类、3 一级分组（门店精选/品牌好物/常规食饮）及 `g`/`ml` 单位 100% 自洽；
     - 营养成分物理自洽（`P + C + F <= 100.5`、`kcal <= 902`、Atwater 能量偏差在合理范围内且豁免酒类/多元醇/高纤/发酵酱油、钠与单份克重合理）。
3. **方案 A 架构落地（首屏更轻、离线秒开、搜索流畅）**：
   - **首屏 JS 瘦身**：内置核心库仅保留约 **2,200–2,400 条**国内高频基础食材与手编核心门店/品牌（前端食品库 JS chunk 从 1.35 MB 降至 **≤ 350 KB**）。
   - **静态紧凑分片按需加载**：全量扩充数据以紧凑数组 JSON 存放于 `public/food-data/`（兼容 Vite Web、Cloudflare Workers `ASSETS`、PWA Service Worker 与 Capacitor Android/iOS 离线打包）。
   - **目录秒开 + 分片下钻 + 倒排索引检索**：打开食品库先读轻量 `manifest.json` 秒显全部门店/品牌列表与 1,000 项常规食饮；点进某家门店/品牌仅拉取对应单个分片；全库搜索通过倒排索引精准定位并加载命中分片（并支持条码 O(1) 分桶离线查库）。

### 非目标
- 不建设需要运维的线上后端数据库（如 Cloudflare D1 / 独立搜索服务）。
- 不修改现有用户自定义食品、收藏、饮食记录数据结构与本地存储 schema（`storage.ts` 存储格式保持完全向后兼容）。
- 不改动已移除的「空搜索底部 `AI 查询“xxx”` 按钮」交互，且严格遵守应用内禁止添加解释性备注卡片的文案规范（`.agents/rules/no-in-app-notes.md`）。

### 反目标（出现即视为失败）
- 为强凑 1,000 家门店或每家 20 款而用 AI 编造虚假门店、虚构菜品或编造营养成分表。
- 将无关商品按关键字误挂品牌（例如把 `King Crab` 挂到 `汉堡王`、`Bell Peppers` 挂到 `塔可钟`）。
- 引入大量未翻译英文或生硬机翻乱码（如 `西罗普`、`绒面革`、`我是柳树`）。
- 扩充后导致首屏 JS 体积膨胀、打开食品库白屏卡顿，或在手机端输入搜索字时掉帧卡死。

---

## 3. 已确认约束

1. **多端运行约束**：项目同时面向浏览器（Vite + Cloudflare Workers 静态资源）、PWA（[public/sw.js](../../../public/sw.js)）与 Capacitor Android/iOS 原生打包（静态资产位于 `public/`，构建后进入 `dist/` 再同步到原生包）。所有新增静态分片必须放在 `public/food-data/`，通过相对路径 `/food-data/...` 加载，并在 `sw.js` 中走缓存优先策略，确保 100% 离线可用。
2. **包体预算**：
   - 前端首屏内置核心库 JS chunk 压降至 **≤ 350 KB**（原为 1.35 MB）；
   - `public/food-data/` 全部 JSON 分片、清单、倒排索引与条码指针桶合计 **gzip ≤ 3.5 MB**（单分片 gzip **≤ 90 KB**，`manifest.json` gzip **≤ 120 KB**）。
   - 保留现有全部 **2,296 条手编核心** + **7,717 条已清洗旧线上数据**（不删减现有大品牌的 ≥100 款既有条目，保证零回归）；仅对**新增门店/品牌**施加单实体上限（每个新增实体优先收录 **20–40 款**最具代表性的真实合规 SKU，确保在预算内覆盖尽可能多的门店与品牌）。
3. **既有接口兼容**：
   - `BUILTIN_FOOD_DB`（核心内置库）、`getFoodPoolForMeal`、`getDynamicMealSuggestions`、`fuzzySearchFoods`、`groupFoodsByBrand`、`getFoodSubCategory`、`getFoodLibraryCategory`、`resolveServingUnit` 等同步导出保持签名兼容，避免破坏既有调用点与测试。
   - 新增的异步分片加载器需同时支持浏览器 `fetch('/food-data/...')` 与 Node.js 测试环境本地读取 `public/food-data/`（沿用 [imeAssetLoader.ts](../../../src/services/imeAssetLoader.ts) 的双端注入/加载模式）。
4. **数据源现实边界**：
   - **USDA FoodData Central**（官方政府数据，已验证 200 OK 可直连下载）：`Foundation`（462 KB）、`FNDDS Survey`（3.8 MB）、`SR Legacy`（13.4 MB）、`Branded Foods`（203 MB JSON zip，含 ~45 万条带 `brandOwner`/`brandName`/`brandedFoodCategory`/真实 UPC 条码与 FDA 营养标签商品）。
   - **Open Food Facts**（已验证 `cn.openfoodfacts.org` API 200 OK、`en.openfoodfacts.org.products.csv.gz` 1.56 GB 200 OK）：用于补足中国/港台/日韩/东南亚及欧洲商超自有品牌（如盒马/山姆/全家/罗森/7-11/Carrefour/Auchan/Tesco/M&S/Waitrose/Aldi/Lidl/REWE/Migros/Mercadona/AEON 等）与包装食品品牌。

---

## 4. 实现方案（用户已选定：方案 A + 数据范围 ②）

### 曾评估的架构方案与取舍
- **方案 A（已选定）**：核心库内置 + `public/food-data/` 静态紧凑分片按需加载 + 倒排索引。100% 离线可用、首屏 JS 从 1.35 MB 降至 ≤ 350 KB、扩展性好；代价是需重构异步目录/搜索层且原生包体增加 ~1.5–2.5 MB。
- **方案 B（未采用）**：Cloudflare D1 云端搜索 API。包体最小，但强依赖联网且需运维独立数据库，不满足健康记录离线秒开场景。
- **方案 C（未采用）**：全量打进单个懒加载 JS chunk + Web Worker。打开食品库仍需一次性解析 5–6 MB JS 与 30–50 MB 内存，老旧手机卡顿且无扩展余地。

---

## 5. 架构与数据管线详细设计

### 5.1 前端数据分层与静态资产结构（`public/food-data/`）

将现有 [catalogOnline10k.ts](../../../src/data/catalogOnline10k.ts)（原 1 MB 静态 JS）迁出前端主包，与新采集的真实扩充数据统一合并构建到 `public/food-data/`：

```text
public/food-data/
├── manifest.json          # 目录清单 + 1,000 项常规食饮 + 分片路由表（gzip ≤ 100 KB）
├── search-index.json      # 轻量倒排索引：2-gram/词元/拼音首字母/英文词 -> 命中分片与品牌索引（gzip ≤ 350 KB）
├── barcodes/
│   └── b-00.json .. b-15.json   # 按条码哈希分 16 桶，仅存 barcode -> shardId 轻量指针（合计 gzip ≤ 150 KB），扫码 O(1) 定位后拉取对应单分片
└── shards/
    └── s-00.json .. s-31.json   # 32 个紧凑商品分片（每个按品牌稳定哈希归属，单分片 gzip ≤ 90 KB，不重复存长英文别名）
```

#### 文件格式约定
1. **`manifest.json`**：
   - `version`（构建版本号，用于缓存校验）
   - `stats`: `{ totalItems, storeCount, brandCount, regularCount }`
   - `origins`: `string[]`（产地字典表）
   - `stores`: 紧凑数组 `[brandName, count, minKcal, maxKcal, shardId, aliases[]]`，按拼音 A–Z 预排
   - `brands`: 紧凑数组 `[brandName, count, minKcal, maxKcal, shardId, aliases[]]`，按拼音 A–Z 预排
   - `regulars`: 1,000 项常规食饮（去掉已在内置核心库中的部分或全量去重，紧凑行格式）
2. **`shards/s-XX.json`**：
   - 包含落入该分片的全部门店/品牌的商品紧凑行（同一门店/品牌的全部商品保证位于**同一个分片**，因此点击进入任何门店/品牌最多只需 **1 次 fetch**）：
   - 紧凑行格式（去掉重复品牌前缀与冗余 alias，节省 ~45% 体积）：
     `[id, shortName, brandIdxInShard, originIdx, subCatIdx, libCatIdx, roleIdx, isSnack, kcal, protein, carbs, fat, sodiumMg, defG, healthyG, giIdx, barcode?, servingHint?, extraAliases?]`
   - 前端解包时自动将 `brand + ' ' + shortName`（按现有连体名规则如 `维他奶` 不拆断）还原为标准 `FoodItem`。
3. **`search-index.json`**：
   - 倒排映射：`token -> number[]`（命中该 token 的分片 ID 列表，每个分片 0–31 用位掩码 `uint32` 表示！）。
   - **关键优化**：因为只有 32 个分片，每个索引键的值只需要**单个 32 位整数位掩码（`number`）**！例如 `"燕麦": 1048609` 仅占 ~10 字节！
   - 即使 25,000 个中文双字词/单字/拼音简拼/英文品牌词，整张位掩码倒排表原始大小仅 **~350–450 KB（gzip ~120 KB）**！
   - **检索流程**：
     1. 输入 `query` 时（如 `"燕麦拿铁"`），先瞬间在内存中的核心库 + `manifest.json`（全部 2,000 家门店/品牌名 + 1,000 项常规食饮）+ 已缓存分片里给出即时结果（< 5ms）。
     2. 同时用 `search-index.json` 对 `query` 分词取交集位掩码，精确算出包含匹配商品的分片 ID（通常仅 1–6 个分片；极宽泛单字词如 `"牛"` 按相关度优先加载前 6 个高频分片，支持按需继续加载），并发拉取未缓存分片并在本地精确打分排序（沿用 `fuzzySearchFoods` 评分体系）。
     3. 扫码查条码（[visionService.ts](../../../src/services/visionService.ts) 的 `lookupFoodByBarcode`）：先查内存核心与自定义库 → 算 `barcodeHash % 16` 拉取单个 `barcodes/b-XX.json`（~8 KB gzip 轻量指针表）拿到 `shardId` → 拉取该单个分片精确匹配 `barcode` → 未命中再走 L2 Open Food Facts 联网兜底。

### 5.2 前端服务层与 UI 集成

新增 `src/services/foodCatalogLoader.ts`（统一管理缓存、Promise 去重、订阅更新与 Node 测试读取）：
- `ensureCatalogManifest()`: 懒加载并缓存 `manifest.json`，合并内置核心库与 `manifest` 生成全量 3 分组目录视图（门店精选 / 品牌好物 / 常规食饮）。
- `ensureBrandFoodsLoaded(brandName)`: 查 `manifest` 找到该门店/品牌对应的单个 `shardId`，拉取并解包该分片缓存，返回该门店/品牌的完整 `FoodItem[]`（与内置核心库中该品牌的条目按 ID/品名去重合并，手编核心优先）。
- `searchCatalogAsync(query, customFoods, mealType?)`: 结合核心库 + `manifest` 品牌/门店命中 + 位掩码倒排索引精准拉取对应分片，返回与原 `fuzzySearchFoods` 完全兼容的 `FoodItem[]` 排序结果（含拼音同音字与模糊音匹配）。
- `lookupCatalogBarcodeAsync(barcode)`: O(1) 加载单个条码桶文件，离线覆盖全库数万条带条码商品。

组件适配点：
- **[FoodLibraryModal.tsx](../../../src/components/FoodLibraryModal.tsx)**：
  - 打开弹窗时触发 `ensureCatalogManifest()`；未加载完前先显示核心内置库，加载完成后无缝刷新为全量门店/品牌/常规食饮列表（顶部数量实时显示如 `1,000 家` / `1,000 个` / `1,000 项`）。
  - 浏览一级列表直接读取 `manifest` 聚合元数据（无需把 4 万条 `FoodItem` 全部解包进内存）。
  - 点击任意门店/品牌卡片进入二级页时调用 `ensureBrandFoodsLoaded(brand)`，显示轻量骨架/加载态，分片就绪后展示全部 ≥20 款单品（已缓存的分片 0ms 瞬开）。
  - 全库搜索调用 `searchCatalogAsync`，输入防抖 + 取消过期异步请求（避免乱序覆盖）。
- **[DietModal.tsx](../../../src/components/DietModal.tsx)**：
  - 无搜索词时的「餐次推荐 / 复用昨日同餐」继续 0ms 同步读取内置核心库（体验零延迟）。
  - 输入搜索词时先同步展示核心库命中，同时异步触发 `searchCatalogAsync` 补全分片命中；点击进入搜索命中的门店/品牌同样自动加载对应分片。
- **[visionService.ts](../../../src/services/visionService.ts)**：
  - `lookupFoodByBarcode` 与本地营养查表自动接入 `lookupCatalogBarcodeAsync` 与异步分片检索（L1 离线覆盖率从 ~7,700 条码跃升至 30,000+ 条码，继续 0 Token）。
- **[public/sw.js](../../../public/sw.js)**：
  - 将 `/food-data/manifest.json` 与 `/food-data/search-index.json` 加入 `CORE_ASSETS` 预缓存（约 220 KB gzip），确保 PWA 断网时仍能打开完整 2,000 家目录与索引；
  - 将 `/food-data/` 整体加入不可变静态资产缓存优先白名单（分片与条码桶按需缓存，已访问分片永久离线秒开）；版本号升级至 `vitallite-v21`。
  - Capacitor Android/iOS 原生端通过打包全量 `public/food-data/` 实现 100% 离线可用；Web/PWA 断网访问未缓存分片时自动降级展示内置核心库（2,296 条），仅在真实请求失败时显示一行简短离线错误提示（遵循 `.agents/rules/no-in-app-notes.md`）。

### 5.3 真实数据采集、清洗、精准翻译与校验管线（`scripts/catalog-pipeline/`）

所有数据扩充通过可复现、可审计的离线构建脚本完成（原始下载缓存放在临时目录，不提交进 Git；只提交清洗脚本与最终生成的 `public/food-data/`）：

1. **阶段 1 — 多源真实数据拉取**：
   - **常规食饮（目标精确 1,000 项）**：以现有 632 项为核心，结合《中国食物成分表（第6版）》常见中式基础食材/蔬菜/水果/水产/禽畜/杂粮/豆制品的静态核验种子 + USDA Foundation & SR Legacy & FNDDS 官方标准食材，严格去重并精确达成 **1,000 项**。
   - **中文/亚洲品牌与门店优先**：全量保留现有 2,296 条手编国内核心数据 + 7,717 条已清洗旧线上条目；对 USDA/OFF 中查不到更多官方数据的国内连锁门店（如老乡鸡、西贝、鲍师傅等），保持现有条目不变，**绝不编造虚假菜品**；同时通过 `cn.openfoodfacts.org` 与 OFF 静态全库（`en.openfoodfacts.org.products.csv.gz` 流式读取）提取中国大陆/港台/新加坡/日韩及欧洲真实零售商超自有品牌与食品品牌。
   - **USDA 官方数据扩充**：下载 `FoodData_Central_branded_food_json_2025-04-24.zip`（203 MB）+ `SR Legacy`（13.4 MB）+ `FNDDS`（3.8 MB），**严格依据结构化字段 `brandOwner` / `brandName`（绝不按商品描述关键字猜品牌）**提取真实门店自有品牌、连锁餐饮与包装食品品牌。
2. **阶段 2 — 严格实体归属（Store vs Brand）、自有子品牌归并与长尾边界**：
   - **商超自有子品牌归并**：所有大型商超的自有子品牌统一归并回母商超名下（沿用 `Kirkland Signature -> 开市客`、`Member's Mark -> 山姆` 规则，如 `Great Value`/`Marketside`/`Sam's Choice` → `沃尔玛`，`Good & Gather`/`Market Pantry` → `Target`，`Simple Truth`/`Private Selection` → `Kroger`，`Hacendado` → `Mercadona`，`Topvalu` → `永旺`）。
   - **门店精选长尾边界（用户已确认选项 1）**：除国内与全球主流连锁餐饮、便利店、大型商超外，**纳入欧美/日韩真实区域性连锁超市**（如 `Hy-Vee`、`Eroski`、`Wegmans`、`Weis`、`Schnucks`、`Aldi` 等）与**常见连锁药妆/折扣店**（如 `CVS`、`Walgreens`、`dm`、`Dollar General` 等），以真实数据尽量逼近 1,000 家；**排除 B2B 餐饮批发供应链**（如 `Sysco`、`US Foods`、`Gordon Food Service` 等非消费者终端门店）。
   - **数量分配策略**：每个实体按合规真实 SKU 排序，优先收录满 20 款的真实门店与品牌；既有 7,717 条旧线上条目全量保留，新增实体默认每个保留 **20–40 款**最具代表性的合规 SKU，防止单个超大商超挤占全库体积预算。
3. **阶段 3 — 命名展示规则与纯本地精准中文翻译门控**：
   - **品牌/门店名规则（用户已确认选项 1）**：有公认中文译名的使用中文（如 `沃尔玛`、`开市客`、`雀巢`、`家乐福`、`永旺`），**无公认中文译名的冷门海外品牌/门店保留官方英文原名**（与现有 `Manner`、`Keep`、`M Stand` 一致），避免生硬音译；中文与英文品牌名均可参与 A–Z 索引与双语搜索。
   - **纯本地可复现商品品名翻译（零外部付费 API）**：中文原生条目保留清洗后中文名；英文 USDA/OFF 商品通过「实体官方中文译名表 + USDA 官方类目词典 + 多千条食品/配料/烹饪工艺双语短语词典 + 英语食品短语语法重排」生成自然中文品名，原始英文词元写入 `search-index.json` 支持中英双语检索。
   - **严格零乱码门控**：由于 USDA（45 万+）与 OFF（350 万+）候选池极大，任何翻译后残留未译英文杂词、无法辨识的怪异缩写、日韩假名/谚文或命中已知机翻黑名单的商品**直接淘汰**，仅允许 100% 清晰自然的中文品名入库。
4. **阶段 4 — 物理营养与分类全量强校验**：
   - 每一条候选商品必须通过全量硬规则校验：
     - `kcal >= 0 && kcal <= 902`，`P >= 0 && C >= 0 && F >= 0`，`P + C + F <= 100.5`；
     - 非酒类/非多元醇/非高纤/非发酵酱油项，Atwater 推算热量与标称热量偏差 `<= 25%`（且无全零宏量）；
     - 钠含量与单份份量符合该品类物理常识（拒绝百倍钠错录与整箱/整罐错当单份）；
     - 经现行 `getFoodSubCategory` / `getFoodLibraryCategory` / `resolveServingUnit` 校验，13 细分品类、5 大分类与 `g`/`ml` 单位 100% 自洽。
5. **阶段 5 — 产物编译与体积/回归验证**：
   - 生成 `public/food-data/` 全部 JSON 分片、位掩码倒排索引与条码桶；
   - 自动运行全库审计脚本、体积门控校验（manifest/单分片/总 gzip 体积）与单元测试，全部通过后输出数据来源与最终达成数量报告。

---

## 6. 用户定下的关键决策 vs. 建造者决定

### 用户已确认
- **加载与性能架构**：采用 **方案 A**（核心内置 + `public/food-data/` 静态紧凑分片按需加载 + 倒排索引）。
- **数据真实性原则**：**真实数据优先**；如实际真实可核验门店/品牌或单店 20 款存在上限冲突，以真实数据为准，绝不编造。
- **数据地域与门店收录范围**：**国内优先 + 全球真实数据补足**；「门店精选」纳入欧美/日韩真实区域性连锁超市与连锁药妆/折扣店，商超自有子品牌归并到母商超名下，排除 B2B 餐饮批发商。
- **冷门海外品牌/门店命名**：有公认中文名的用中文，无公认中文名的**保留官方英文原名**；所有商品具体品名全汉化并过严格乱码门控。

### 建造者已作出的工程决定（供核对，如有异议可直接调整）
- **旧数据零删除 + 新实体单店上限 + 条码轻量指针**：全量保留现有 2,296 条核心与 7,717 条旧线上数据（不裁减现有大品牌的 ≥100 款条目），仅对新增实体控制在 20–40 款/家；条码桶仅存 `barcode -> shardId` 指针、分片不重复存英文别名，总静态体积预算定为 **gzip ≤ 3.5 MB**（首屏 JS 压降至 ≤ 350 KB，单分片 ≤ 90 KB gzip）。
- **纯本地离线翻译管线**：不依赖外部付费翻译/大模型 API，完全通过本地词典 + USDA 类目映射 + 烹饪语法引擎 + 严苛淘汰门控实现 100% 可复现构建。
- **缺口补齐方式**：常规食饮 368 项缺口通过《中国食物成分表（第6版）》常见中式食材/菜肴核验种子 + USDA Foundation/SR Legacy/FNDDS 官方数据补齐至精准 1,000 项；国内连锁门店在官方及 OFF/USDA 中查不到更多真实记录的保持现有条目不变。
- **Web / PWA 离线策略**：Service Worker 预缓存 `manifest.json` 与 `search-index.json`（~220 KB gzip），分片与条码桶按需缓存；Capacitor Android/iOS 原生端直接打包全量 `public/food-data/` 实现 100% 离线，Web 端离线命中未缓存分片时降级内置核心库 2,296 条。
- **分片与测试升级细节**：采用 32 个分片（单 `uint32` 位掩码倒排索引），升级 `tests/healthModules.test.ts` 同时覆盖核心同步库与全量分片异步库的计数、加载、检索、分类、单位与物理营养不变量。
