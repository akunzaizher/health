# 食品库扩充与分片按需加载 实现计划

> **面向 AI 代理的工作者：** 必需子技能：使用 subagent-driven-development（推荐）或 executing-plans 逐任务实现此计划。步骤使用复选框（`- [ ]`）语法来跟踪进度。

**目标：** 将食品库扩充至常规食饮 1,000 项、品牌好物目标 1,000 个（单品牌尽量 ≥20 款）、门店精选真实数据上限内尽量逼近 1,000 家（单店尽量 ≥20 款），并落地「核心内置 + `public/food-data/` 32 分片按需加载 + uint32 位掩码倒排索引」架构。

**架构：** 保留现有 2,296 条手编国内核心条目同步内置于前端 JS（首屏食品库 JS chunk ≤ 350 KB），将原 7,717 条线上数据与新采集清洗的真实 USDA + Open Food Facts + 《中国食物成分表》数据共同编译为 `public/food-data/` 下的 `manifest.json`、32 个紧凑商品分片、1 个位掩码倒排索引与 16 个条码指针桶；前端经 `foodCatalogLoader.ts` 按需拉取并缓存，兼容 Vite Web、PWA Service Worker 与 Capacitor Android/iOS 原生离线运行。

**技术栈：** TypeScript 5.8、React 19、Vite 6、Node.js 22 原生 `fetch` / `node:zlib` / `node:test`、Open Food Facts & USDA FoodData Central 官方批量数据集。

**规格：** [2026-12-15-food-catalog-expansion-design.md](../specs/2026-12-15-food-catalog-expansion-design.md)

---

## 全局约束

- **数据真实性红线**：全部数据必须来自可核验真实数据源（现有手编核心 + 《中国食物成分表（第6版）》核验种子 + USDA Foundation/SR Legacy/FNDDS/Branded Foods + Open Food Facts），严禁 AI 编造虚假门店、菜品或营养表；若真实门店不足 1,000 家按真实上限如实交付。
- **实体归属与命名规则**：商超自有子品牌统一归并至母商超名下；门店精选纳入欧美/日韩真实区域连锁超市与连锁药妆/折扣店，排除 B2B 餐饮批发商；品牌/门店名有公认中文名用中文、无公认中文名保留官方英文原名；所有商品品名必须含自然中文、零残留日韩假名/谚文、零乱码与零关键字误挂品牌。
- **既有数据零删除**：现有 2,296 条手编核心与 7,717 条已清洗旧线上条目完整保留（不削减现有大品牌的 ≥100 款条目），仅对新增实体控制单实体 20–40 款上限。
- **体积硬预算**：首屏内置食品库 JS chunk **≤ 350 KB**；`public/food-data/` 全量文件合计 **gzip ≤ 3.5 MB**，其中 `manifest.json` **gzip ≤ 120 KB**，单分片 `shards/s-XX.json` **gzip ≤ 90 KB**。
- **数据自洽硬门控**：唯一 ID、唯一归一化中文品名、唯一条码；5 大分类 / 13 细分品类 / `g` 与 `ml` 单位 100% 自洽；`P + C + F <= 100.5`、`kcal <= 902`、非酒类/多元醇/高纤/发酵酱油项 Atwater 偏差合理；`audit-food-library.ts` 0 报错。
- **UI 文案规范**：严格遵守 `.agents/rules/no-in-app-notes.md`，严禁在页面/弹窗中添加实现原理、数据来源科普或默认行为解释卡片，仅在真实加载失败时显示一行简短报错；保持空搜索状态下无底部 `AI 查询“xxx”` 按钮。
- **兼容与离线**：`BUILTIN_FOOD_DB` 及既有同步函数签名保持兼容；`public/sw.js` 升级至 `vitallite-v21` 预缓存 `manifest.json` 与 `search-index.json`，`/food-data/` 走缓存优先，Web 端断网未命中分片时自动降级内置核心库 2,296 条。

## 审查重点（Review Focus）

1. **连续快速输入导致异步搜索乱序覆盖**：用户连续输入 `"牛"` → `"牛奶"` → `"牛奶糖"` 时，先发出的宽泛搜索晚返回覆盖掉后一次精准结果。→ 必须在任务 1 与任务 5 用请求序号/Abort 守卫锁死（任务 1 测试 + 任务 5 集成）。
2. **断网/分片 404 时食品库白屏或无限转圈**：Web/PWA 断网点击未缓存的海外门店卡片或搜索未缓存分片时，若不捕获异常会导致二级页卡死或崩溃。→ 必须在任务 1 返回可控降级结果并在任务 5 展示核心库已有条目或单行简短错误提示（任务 1 离线降级测试）。
3. **同一品牌同时存在于内置核心库与分片中导致重复卡片或计数翻倍**：如 `山姆`、`麦当劳`、`伊利`、`旺旺` 既有手编核心条目又有分片条目，目录统计 `count` 与二级页列表若未按归一化品名/ID 去重合并，会出现重复款或总数错乱。→ 必须在任务 1 合并逻辑与任务 3 构建脚本里严格去重并用单元测试钉死（任务 1 测试）。
4. **搜索极宽泛单字（如 `"奶"`、`"肉"`、`"a"`）触发全量 32 个分片同时拉取打爆弱网带宽**：单字命中所有 32 个分片时必须限制并发与单次最多拉取分片数（如按相关性优先拉取最多 8 个分片，或已有足够高分命中时早停），禁止一次并发 32 个 HTTP 请求。→ 必须在任务 1 测试验证最大分片拉取上限。
5. **条码扫描在 `lookupFoodByBarcode` 中误把缺失条码当网络异常或破坏既有 L2 兜底测试**：若条码桶未命中（例如测试中模拟的 `6901234567890`），必须静默返回 `null` 并顺利走 L2 Open Food Facts 兜底；且单测未加载 `public/food-data/` 或离线时绝不抛未捕获异常。→ 必须在任务 1 与任务 5 回归测试中覆盖。

---

## 文件结构

| 文件 | 职责 |
| :--- | :--- |
| `src/types/foodCatalog.ts` | 定义 `FoodCatalogManifest`、`CompactShardFile`、`CompactFoodRow`、`FoodSearchIndex`、`BarcodeBucketMap` 与目录摘要条目类型 |
| `src/services/foodCatalogLoader.ts` | 方案 A 运行时加载器：双端加载（浏览器 `fetch` / Node 注入或 `fs`）、32 分片内存缓存、单 `uint32` 位掩码倒排搜索（含宽泛查询分片上限）、条码 O(1) 桶指针查询、核心与分片品牌合并去重、离线优雅降级 |
| `scripts/catalog-pipeline/entityTaxonomy.ts` | 门店/品牌官方中文译名表、商超自有子品牌归并规则（如 `Great Value -> 沃尔玛`、`Topvalu -> 永旺`）、门店白名单、B2B 批发商黑名单 |
| `scripts/catalog-pipeline/foodTranslator.ts` | 纯本地离线食品烹饪翻译引擎（USDA 类目词典 + 多千条食品/口味/部位/工艺短语表 + 语法重排 + 英文残留/日韩假名/机翻黑名单门控） |
| `scripts/catalog-pipeline/nutritionValidator.ts` | 候选商品物理营养校验（`P+C+F <= 100.5`、`kcal <= 902`、Atwater 偏差与豁免、百倍钠与单份份量常识）及分类/单位自洽校验 |
| `scripts/catalog-pipeline/cnRegularSeeds.ts` | 《中国食物成分表（第6版）》常见中式食材、蔬菜、水果、水产、肉禽部位、豆制品、杂粮与家常菜核验种子（补齐常规食饮至 1,000 项） |
| `scripts/build-food-shards.ts` | 端到端数据构建脚本：拉取/缓存 USDA (`Foundation`/`SR Legacy`/`FNDDS`/`Branded`) + Open Food Facts (`cn` API & 流式 CSV)，合并保留 2,296 手编核心与 7,717 旧线上条目，清洗去重校验，编译输出 `public/food-data/` 全部产物并执行体积硬门控 |
| `public/food-data/*` | 生成的静态紧凑数据：`manifest.json`、`search-index.json`、`shards/s-00..31.json`、`barcodes/b-00..15.json` |
| `src/data/foodDatabase.ts` | 核心内置库剥离静态 `CATALOG_ONLINE_10K`（原文件迁至 `scripts/catalog-pipeline/legacyOnlineSeeds.ts` 保留可复现构建），保留 2,296 手编核心并导出兼容别名 `BUILTIN_FOOD_DB`，同步更新 `BRAND_ALIAS_MAP` / `PHYSICAL_STORE_BRANDS` |
| `vite.config.ts` | 更新 `manualChunks` 确保瘦身后食品库核心 chunk 独立打包且 ≤ 350 KB |
| `public/sw.js` | 升级至 `vitallite-v21`，将 `/food-data/manifest.json` 与 `/food-data/search-index.json` 加入 `CORE_ASSETS`，将 `/food-data/` 加入缓存优先白名单 |
| `src/components/FoodLibraryModal.tsx` | 接入 `foodCatalogLoader`：打开秒显全量目录（门店/品牌/常规食饮）、按需加载单分片、取消过期异步搜索、断网优雅降级核心库 |
| `src/components/DietModal.tsx` | 搜索时即时展示核心库命中 + 异步补全分片命中（带过期请求取消）；点进搜索命中的门店/品牌按需补全分片 |
| `src/services/visionService.ts` | `lookupFoodByBarcode` 接入 O(1) 条码桶查分片；`searchLocalNutritionTableAsync` 接入全量分片检索 |
| `scripts/audit-food-library.ts` | 升级支持审计「内置核心 + 全量 32 分片 + 常规食饮」全部条目、验证 0 冲突与体积预算 |
| `tests/foodCatalogLoader.test.ts` | 任务 1 单元测试（解包、合并去重、位掩码检索、宽泛词上限、条码指针、断网降级、并发防乱序） |
| `tests/healthModules.test.ts` | 升级全库计数与不变量测试，同时验证核心内置库与全量分片库 |

---

### 任务 1：分片数据模型与异步加载引擎（`foodCatalogLoader`）

**文件：**
- 创建：`src/types/foodCatalog.ts`
- 创建：`src/services/foodCatalogLoader.ts`
- 测试：`tests/foodCatalogLoader.test.ts`

- [ ] **步骤 1：创建类型定义 `src/types/foodCatalog.ts`**

定义精确接口与构建/运行期共用的紧凑枚举下标表：
- 枚举常量表（供解包与构建脚本共用，禁止魔法数字）：
  - `COMPACT_SUB_CATEGORIES`: `readonly FoodSubCategory[]`（全部 13 个细分品类固定顺序）
  - `COMPACT_LIBRARY_CATEGORIES`: `readonly FoodLibraryCategory[]`（`['常规', '零食', '乳品', '饮品', '冰品']`）
  - `COMPACT_MEAL_ROLES`: `readonly FoodCategory[]`（`['carb', 'protein', 'vegetable', 'fruit', 'drink']`）
  - `COMPACT_GI_LEVELS`: `readonly ('low' | 'medium' | 'high')[]`（`['low', 'medium', 'high']`）
- `CatalogBrandSummary`: `{ brand: string; brandKind: BrandEntityKind; count: number; minKcal: number; maxKcal: number; shardId: number; aliases?: string[] }`
- `CompactBrandSummary`: `[brand: string, count: number, minKcal: number, maxKcal: number, shardId: number, aliases?: string[]]`（仅统计位于分片中的非核心条目，与内置核心库严格互斥，以便目录聚合直接相加不重算）
- `CompactFoodRow`: `[id: string, shortName: string, brandIdx: number, originIdx: number, subCatIdx: number, libCatIdx: number, roleIdx: number, isSnack: 0 | 1, kcal: number, protein: number, carbs: number, fat: number, sodiumMg: number, defG: number, healthyG: number, giIdx: number, barcode?: string | null, servingHint?: string | null, extraAliases?: string[] | null]`（常规食饮行 `brandIdx = -1`）
- `FoodCatalogManifest`: `{ version: string; stats: { totalItems: number; storeCount: number; brandCount: number; regularCount: number }; origins: string[]; stores: CompactBrandSummary[]; brands: CompactBrandSummary[]; regulars: CompactFoodRow[] }`
- `CompactShardFile`: `{ shardId: number; brands: string[]; origins: string[]; rows: CompactFoodRow[] }`
- `FoodSearchIndex`: `{ version: string; tokenMask: Record<string, number> }`（`tokenMask` 值为 32 位无符号整数分片位掩码；品牌/门店名检索直接复用 `manifest.stores` 与 `manifest.brands`，不在索引中重复存储）
- `BarcodeBucketMap`: `Record<string, number>`（`barcode -> shardId`）

- [ ] **步骤 2：编写失败的单元测试 `tests/foodCatalogLoader.test.ts`**

编写 6 个测试覆盖核心契约与全部审查重点：
1. `unpackCompactRow` / `unpackShardRows` / `unpackRegularRows` 正确把紧凑行还原为完整 `FoodItem`（含 `kj = Math.round(kcal * 4.184)`、品牌连体名不拆断如 `维他奶`、常规行 `brandIdx = -1` 无品牌前缀、`subCategory`/`libraryCategory`/`category`/`mealScopes` 与可选 `extraAliases`）。
2. `mergeCoreAndShardBrandFoods` 与 `mergeCatalogDirectory` 对同品牌（如 `山姆`）核心库与分片条目按 ID 和归一化品名去重合并，手编核心优先，且不出现重复条目或目录总数翻倍（审查重点 #3）。
3. `searchCatalogAsync` 依据 `tokenMask` 交集仅拉取命中分片（而非全部 32 片）；对极宽泛单字查询命中 32 片时，单次最多拉取 `MAX_SEARCH_SHARDS = 8` 个分片（审查重点 #4）。
4. 并发调用 `searchCatalogAsync` 配合 `createLatestRequestGuard()` 验证先发出但晚返回的旧请求被丢弃，不覆盖最新查询结果（审查重点 #1）。
5. `lookupCatalogBarcodeAsync` 按 `hashBarcodeToBucket(barcode)` 仅请求 1 个条码桶 + 1 个目标分片命中条目；未命中时静默返回 `null` 不抛错（审查重点 #5）。
6. 模拟 `fetch` 断网抛错时，`ensureCatalogManifest`、`ensureBrandFoodsLoaded` 与 `searchCatalogAsync` 优雅降级返回核心内置库数据并标注 `offlineFallback: true`，不抛出未捕获异常（审查重点 #2）。

- [ ] **步骤 3：运行测试确认失败**

运行：`node --import ./scripts/register-ts-loader.mjs --test tests/foodCatalogLoader.test.ts`
预期：FAIL，模块 `src/services/foodCatalogLoader.ts` 不存在。

- [ ] **步骤 4：实现 `src/services/foodCatalogLoader.ts`**

实现并导出以下签名：
- `export const FOOD_SHARD_COUNT = 32;`
- `export const BARCODE_BUCKET_COUNT = 16;`
- `export const MAX_SEARCH_SHARDS = 8;`
- `export function hashBrandToShardId(brand: string): number`（FNV-1a 32-bit mod 32，构建期与运行期共用）
- `export function hashBarcodeToBucket(barcode: string): number`（FNV-1a 32-bit mod 16，构建期与运行期共用）
- `export function unpackCompactRow(row: CompactFoodRow, brands: readonly string[], origins: readonly string[]): FoodItem`
- `export function unpackShardRows(shard: CompactShardFile): FoodItem[]`
- `export function unpackRegularRows(manifest: FoodCatalogManifest): FoodItem[]`
- `export function mergeCoreAndShardBrandFoods(coreItems: readonly FoodItem[], shardItems: readonly FoodItem[]): FoodItem[]`
- `export function mergeCatalogDirectory(coreFoods: readonly FoodItem[], manifest: FoodCatalogManifest | null): { stores: CatalogBrandSummary[]; brands: CatalogBrandSummary[]; regulars: FoodItem[] }`
- `export function setFoodCatalogFetcherForTest(fetcher: ((relPath: string) => Promise<unknown>) | null): void` & `export function resetFoodCatalogLoaderCache(): void`
- `export async function ensureCatalogManifest(): Promise<FoodCatalogManifest | null>`（Promise 去重 + 浏览器 `fetch('/food-data/manifest.json')` + Node 环境自动回退读取 `public/food-data/`）
- `export async function ensureSearchIndex(): Promise<FoodSearchIndex | null>`
- `export async function ensureShardLoaded(shardId: number): Promise<FoodItem[]>`
- `export async function ensureBrandFoodsLoaded(brand: string, corePool?: FoodItem[]): Promise<{ items: FoodItem[]; offlineFallback: boolean }>`
- `export async function searchCatalogAsync(query: string, options: { customFoods?: FoodItem[]; coreFoods?: FoodItem[]; mealType?: MealType; maxShards?: number }): Promise<{ items: FoodItem[]; offlineFallback: boolean; totalCandidateShards: number }>`
- `export async function lookupCatalogBarcodeAsync(rawBarcode: string): Promise<FoodItem | null>`
- `export async function loadAllShardedFoods(): Promise<FoodItem[]>`（供测试与审计脚本读取全量分片 + `manifest.regulars`）
- `export function createLatestRequestGuard(): { next: () => number; isCurrent: (token: number) => boolean }`

注意：浏览器侧在 `ensureCatalogManifest` 失败时缓存短暂失败状态（允许用户重试，不永久锁死）；搜索分词抽取中文 2-gram、中文首字拼音/简拼与小写英文词元，在 `tokenMask` 上做按位与（若多词交集为 0 则退化按位或），优先挑选包含目标品牌分片及位计数命中最多的前 `MAX_SEARCH_SHARDS` 个分片并发拉取。

- [ ] **步骤 5：运行测试确认通过**

运行：`node --import ./scripts/register-ts-loader.mjs --test tests/foodCatalogLoader.test.ts`
预期：6/6 PASS。

- [ ] **步骤 6：Commit**

```bash
git add src/types/foodCatalog.ts src/services/foodCatalogLoader.ts tests/foodCatalogLoader.test.ts
git commit -m "feat(catalog): add sharded food catalog types and async loader with bitmask search"
```

---

### 任务 2：离线数据清洗、实体归属与纯本地翻译管线

**文件：**
- 创建：`scripts/catalog-pipeline/entityTaxonomy.ts`
- 创建：`scripts/catalog-pipeline/foodTranslator.ts`
- 创建：`scripts/catalog-pipeline/nutritionValidator.ts`
- 创建：`scripts/catalog-pipeline/cnRegularSeeds.ts`
- 创建：`scripts/build-food-shards.ts`
- 测试：`tests/catalogPipeline.test.ts`

- [ ] **步骤 1：编写失败的管线单元测试 `tests/catalogPipeline.test.ts`**

覆盖核心规则：
1. `resolveCanonicalEntity(brandOwner, brandName, storesTags)`（来自 `entityTaxonomy.ts`）：
   - 商超自有子品牌归并：`Great Value` / `Marketside` / `Wal-Mart Stores, Inc.` → `{ brand: '沃尔玛', kind: 'store' }`；`Good & Gather` / `Target Stores` → `{ brand: 'Target', kind: 'store' }`；`Simple Truth` / `The Kroger Co.` → `{ brand: 'Kroger', kind: 'store' }`；`Topvalu` → `{ brand: '永旺', kind: 'store' }`；`Hacendado` → `{ brand: 'Mercadona', kind: 'store' }`。
   - 区域超市与药妆/折扣店归入 `store`：`Hy-Vee`、`Wegmans`、`CVS`、`Walgreens`、`Aldi`、`Lidl`、`dm`。
   - B2B 批发商拦截：`Sysco`、`US Foods`、`Gordon Food Service`、`Performance Food Group` → 返回 `null`（排除）。
   - 冷门海外包装品牌无公认中文名时保留官方规范英文名（如 `Sargento`、`Bob's Red Mill`、`Annie's`）且 `kind: 'brand'`；有公认中文名用中文（如 `Nestlé -> 雀巢`、`Danone -> 达能`、`Kraft -> 卡夫`）。
2. `translateFoodProductName(rawDesc, usdaCategory, brandName)`（来自 `foodTranslator.ts`）：
   - 常见英文食品准确译为自然中文（如 `"ORGANIC GREEK YOGURT, STRAWBERRY"` → `"有机草莓希腊酸奶"`；`"ROASTED SALTED ALMONDS"` → `"盐焗烤巴旦木"`；`"WHOLE WHEAT BREAD"` → `"全麦面包"`）。
   - 含乱码、无法翻译的生僻营销词占比过高或残留日韩假名/谚文时返回 `null`（严格淘汰门控）。
3. `validateCandidateNutrition(item)`（来自 `nutritionValidator.ts`）：
   - 拦截 `P + C + F > 100.5`、`kcal > 902`、非酒类/多元醇/高纤/发酵酱油项 Atwater 偏差 > 25%、百倍钠错误、全零宏量但 kcal >= 40。
4. `CN_REGULAR_SEEDS`（来自 `cnRegularSeeds.ts`）：
   - 至少包含 380+ 条来自《中国食物成分表（第6版）》的真实中式基础食材/菜肴，且全部通过 `validateCandidateNutrition`、无重名。

- [ ] **步骤 2：运行测试确认失败**

运行：`node --import ./scripts/register-ts-loader.mjs --test tests/catalogPipeline.test.ts`
预期：FAIL，模块不存在。

- [ ] **步骤 3：实现 `scripts/catalog-pipeline/entityTaxonomy.ts`**

包含：
- `OFFICIAL_CN_ENTITY_NAMES`: 涵盖国内及国际知名零售商超/便利店/连锁餐饮/包装品牌的公认中文译名表（与现有 `src/data/foodDatabase.ts` 的 `BRAND_ALIAS_MAP` 和 `PHYSICAL_STORE_BRANDS` 保持 100% 一致并大幅扩充）。
- `STORE_PRIVATE_LABEL_PARENT`: 大型商超自有子品牌到母商超的完整归并表（Walmart/Target/Kroger/Albertsons/Safeway/Publix/H-E-B/Costco/Sam's/Aldi/Lidl/Trader Joe's/Whole Foods/Meijer/Wegmans/Hy-Vee/Sprouts/CVS/Walgreens/7-Eleven/Carrefour/Auchan/E.Leclerc/Intermarché/Système U/Tesco/Sainsbury's/Asda/Morrisons/Waitrose/M&S/REWE/Edeka/Migros/Coop/Mercadona/Dia/Eroski/Albert Heijn/AEON/Seven & i/Lawson/FamilyMart 等全球数百家零售商超与连锁药妆/折扣店）。
- `B2B_WHOLESALER_BLOCKLIST_RE`: 严格拦截 `Sysco`、`US Foods`、`Gordon Food`、`Performance Food`、`Ben E. Keith`、`Shamrock Foods`、`Dot Foods`、`Foodservice` 等非消费终端批发商。
- `STORE_NAME_PATTERN_RE`: 识别 USDA/OFF 中真实区域超市、杂货店、便利店、药妆、烘焙、咖啡与连锁餐饮实体的规则集（`Supermarkets`、`Grocery`、`Markets`、`Stores`、`Bakery`、`Cafe`、`Restaurant`、`Farms` 零售连锁等），同时避免把普通食品制造商（`Foods Inc.`、`Manufacturing`）错判为门店。
- 导出 `resolveCanonicalEntity(...)`。

- [ ] **步骤 4：实现 `scripts/catalog-pipeline/foodTranslator.ts`**

包含：
- `USDA_CATEGORY_CN_MAP`: 覆盖 USDA Branded Foods 全量 ~230 个官方类目的精准中文映射。
- `CULINARY_PHRASE_DICT`: 按短语长度降序排列的多千条食品/配料/风味/肉禽部位/海鲜/蔬果/烘焙/乳品/饮料/烹饪方式/营养宣称双语短语表（如 `extra virgin olive oil -> 特级初榨橄榄油`、`greek yogurt -> 希腊酸奶`、`peanut butter -> 花生酱`、`sparkling water -> 气泡水`、`dark chocolate -> 黑巧克力`、`sourdough bread -> 酸面包` 等）。
- 英语食品名结构化重排（修饰语/口味/低脂无糖在前 + 核心食品本体词尾在后，保证中文品名符合汉语习惯且与 `getFoodSubCategory` 词尾规则高度一致）。
- 严格门控函数 `translateFoodProductName(...)`：若去除合法品牌/型号词（如 `BBQ`、`XL`、`0%`、`A2`、`B12`、`C`）后仍残留无法识别的英文单词，或含日韩假名/谚文，或命中乱码黑名单，直接返回 `null` 淘汰。

- [ ] **步骤 5：实现 `scripts/catalog-pipeline/nutritionValidator.ts` 与 `scripts/catalog-pipeline/cnRegularSeeds.ts`**

- `nutritionValidator.ts`：导出 `validateCandidateNutrition(item: CandidateNutritionInput): { ok: boolean; reason?: string }`，校验热量上限 (`0..902`)、宏量非负与 `P + C + F <= 100.5`、Atwater 能量偏差（豁免酒类/多元醇/高纤/发酵酱油）、品类钠上限与合理单份克重。
- `cnRegularSeeds.ts`：对照《中国食物成分表（第6版）》整理约 380–420 项现库尚未收录的高频中式常规食饮（涵盖分部位畜禽肉、常见淡水/海水鱼虾贝、地方绿叶菜/根茎/菌菇、应季水果、五谷杂粮/干豆/薯类、豆制品、蛋乳、干果坚果、中式面点、家常菜肴与汤羹），全部自带每 100g 精确能量/蛋白/碳水/脂肪/钠、合理单份克重、GI 等级与别名。

- [ ] **步骤 6：运行管线单元测试确认通过**

运行：`node --import ./scripts/register-ts-loader.mjs --test tests/catalogPipeline.test.ts`
预期：PASS。

- [ ] **步骤 7：实现端到端构建脚本 `scripts/build-food-shards.ts`**

实现完整 5 阶段离线构建流水线（下载缓存放在系统临时目录或 `.cache/food-sources/`，并加入 `.gitignore` 绝不入库）：
1. **拉取官方原始源（带本地缓存，支持断点重跑）**：
   - 下载并解压 USDA `Foundation` (2025-04-24)、`SR Legacy` (2018-04)、`FNDDS` (2024-10-31)、`Branded Foods` (2025-04-24, 203 MB JSON zip)；
   - 通过 `cn.openfoodfacts.org` 拉取中国/港台/新加坡/日韩中文包装食品与门店商品，并流式读取 `en.openfoodfacts.org.products.csv.gz` 提取亚洲及欧洲主流商超自有品牌（控制流式内存 < 300 MB，仅保留完整营养标签且命中白名单/多 SKU 实体）。
2. **保留既有数据且严格互斥**：完整载入现有 2,296 条手编核心（仅用于去重基准与保留，不重复写入分片，保证分片/`manifest.regulars` 与核心库 0 重叠）+ 7,717 条旧线上条目（完整写入对应分片与 `manifest.regulars`，零删除）。
3. **补齐三分组**：
   - **常规食饮**：现有 632 项 + `cnRegularSeeds.ts` + USDA Foundation/SR Legacy 官方标准食材（经翻译与去重）→ 精确达成 **1,000 项**。
   - **门店精选**：保留现有 117 家 → 先用 OFF/USDA 真实数据将现有门店尽量补齐至 ≥20 款 → 再按真实合规 SKU 数排序纳入新增真实门店（商超、区域连锁超市、便利店、药妆折扣店、连锁餐饮），尽量逼近 **1,000 家**（每个新增门店保留 20–30 款最具代表性的合规 SKU；若不足 20 款但确为真实门店，优先排在满 20 款之后，总数不超过 1,000）。
   - **品牌好物**：保留现有 244 个 → 先用 OFF/USDA 真实数据将现有品牌尽量补齐至 ≥20 款 → 再按真实合规 SKU 数排序纳入新增真实包装食品品牌，凑满 **1,000 个**（每个新增品牌保留 20–30 款最具代表性的合规 SKU）。
4. **全量质检与分类自洽**：
   - 对每一条候选数据调用 `getFoodSubCategory`、`getFoodLibraryCategory`、`resolveServingUnit` 与物理营养门控；
   - 归一化品名全局唯一、条码全局唯一、每个分片内无重复。
5. **编译输出 `public/food-data/` 并执行体积门控**：
   - 按 `hashBrandToShardId(brand)` 分配 32 个 `shards/s-00..31.json`；
   - 输出 `manifest.json`（含全量门店/品牌摘要 + 全部 1,000 项常规食饮中的非核心项）；
   - 输出 `search-index.json`（中文 2-gram + 拼音首字母 + 原始英文词元 → 32 位 `uint32` 分片掩码）；
   - 输出 16 个条码指针桶 `barcodes/b-00..15.json`（`barcode -> shardId`）；
   - 校验并打印每个文件的原始体积与 gzip 体积，硬断言：`manifest` gzip ≤ 120 KB、单分片 gzip ≤ 90 KB、总目录 gzip ≤ 3.5 MB。

- [ ] **步骤 8：Commit 管线代码**

```bash
git add .gitignore scripts/catalog-pipeline/ scripts/build-food-shards.ts tests/catalogPipeline.test.ts
git commit -m "feat(catalog): add real-data ingestion, translation, validation, and shard build pipeline"
```

---

### 任务 3：执行真实数据采集与分片产物构建

**文件：**
- 生成：`public/food-data/manifest.json`
- 生成：`public/food-data/search-index.json`
- 生成：`public/food-data/shards/s-00.json` .. `s-31.json`
- 生成：`public/food-data/barcodes/b-00.json` .. `b-15.json`
- 修改：`scripts/audit-food-library.ts`（扩展支持审计全量核心 + 分片库）

- [ ] **步骤 1：运行全量构建管线生成 `public/food-data/`**

运行：`node --import ./scripts/register-ts-loader.mjs scripts/build-food-shards.ts`
预期：
- 成功拉取/解析 USDA + OFF 真实数据集并写入 `public/food-data/`；
- 输出统计摘要：常规食饮 = 1,000 项、品牌好物 = 1,000 个（记录满 20 款占比）、门店精选达到真实数据上限（尽量逼近 1,000 家，记录满 20 款占比）、总条目 35,000–45,000+ 条；
- 体积门控全部绿灯：`manifest.json` gzip ≤ 120 KB，最大单分片 gzip ≤ 90 KB，全目录总 gzip ≤ 3.5 MB。
- 如发现某项翻译漏网或体积略超，迭代调优 `foodTranslator.ts` / `entityTaxonomy.ts` / 单新实体 SKU 上限后重跑至全部指标绿灯。

- [ ] **步骤 2：升级 `scripts/audit-food-library.ts` 以审计全量分片库并运行**

扩展 `scripts/audit-food-library.ts` 合并读取内置核心库 + `loadAllShardedFoods()`，检查全量条目唯一性、中文化、分类/单位自洽、物理营养自洽、条码桶指针有效性与压缩体积预算。
运行：`node --import ./scripts/register-ts-loader.mjs scripts/audit-food-library.ts`
预期：`问题统计 {}`（0 项异常），且随机抽检输出前 30 条新增门店/品牌中文品名全部自然准确无乱码。

- [ ] **步骤 3：Commit 产物与审计脚本**

```bash
git add public/food-data/ scripts/audit-food-library.ts scripts/catalog-pipeline/ scripts/build-food-shards.ts
git commit -m "feat(catalog): build sharded real-data food catalog under public/food-data"
```

---

### 任务 4：核心包瘦身、品牌映射同步与 Service Worker 离线策略

**文件：**
- 修改：`src/data/foodDatabase.ts`
- 修改：`vite.config.ts`
- 修改：`public/sw.js`

- [ ] **步骤 1：瘦身 `src/data/foodDatabase.ts` 与清理静态大块**

- 将 `CATALOG_ONLINE_10K` 从 `BUILTIN_FOOD_DB` 静态导入中移出（因为其全部 7,717 条已完整迁移进 `public/food-data/shards/` 并保留零删除），使 `BUILTIN_FOOD_DB` 保持精简高频核心 2,296 条。
- 同步将 `scripts/catalog-pipeline/entityTaxonomy.ts` 中的核心商超母品牌与新增门店集合同步到 `src/data/foodDatabase.ts` 的 `BRAND_ALIAS_MAP` 与 `PHYSICAL_STORE_BRANDS`（确保用户自定义新增、AI 查询入库或分片解包时对所有新增门店都能准确识别为 `store`）。
- 将 `src/data/catalogOnline10k.ts` 迁移至 `scripts/catalog-pipeline/legacyOnlineSeeds.ts`（并更新 `scripts/build-food-shards.ts` 的导入路径），既彻底移出前端 `src/` 避免打进 bundle，又保持离线构建脚本永久可复现。

- [ ] **步骤 2：检查并更新 `vite.config.ts`**

确保 `manualChunks` 保持 `food-catalog` 独立分块，后续构建验证其未压缩体积 **≤ 350 KB**（原 1,354 KB）。

- [ ] **步骤 3：更新 `public/sw.js` 至 `vitallite-v21`**

- `CACHE_NAME = 'vitallite-v21'`；
- `CORE_ASSETS` 新增 `'/food-data/manifest.json'` 与 `'/food-data/search-index.json'`；
- `isImmutableAsset` 条件新增 `|| url.pathname.startsWith('/food-data/')`（缓存优先，命中后永久秒开）。

- [ ] **步骤 4：运行构建验证首屏 JS 体积达标**

运行：`npm run build`
预期：exit 0，`dist/assets/food-catalog-*.js` 未压缩体积 **≤ 350 KB**，且 `dist/food-data/manifest.json`、`search-index.json`、`shards/`、`barcodes/` 全部存在。

- [ ] **步骤 5：Commit**

```bash
git add src/data/foodDatabase.ts src/data/catalogOnline10k.ts scripts/catalog-pipeline/legacyOnlineSeeds.ts scripts/build-food-shards.ts vite.config.ts public/sw.js
git commit -m "perf(catalog): slim core bundle to <=350KB and configure SW caching for food-data shards"
```

---

### 任务 5：UI（食品库 / 饮食弹窗）与条码扫描异步分片集成

**文件：**
- 修改：`src/components/FoodLibraryModal.tsx`
- 修改：`src/components/DietModal.tsx`
- 修改：`src/services/visionService.ts`
- 测试：`tests/visionModel.test.ts`（或 `tests/foodCatalogLoader.test.ts` 补充条码端到端集成测试）

- [ ] **步骤 1：改造 `src/components/FoodLibraryModal.tsx`**

- 弹窗打开时调用 `ensureCatalogManifest()`：
  - **一级列表（门店精选 / 品牌好物）**：直接用内置核心库聚合结果 + `manifest.stores` / `manifest.brands` 合并生成轻量目录摘要（同一门店/品牌合并 `count`/`minKcal`/`maxKcal`，无需解包 4 万条 `FoodItem`）；顶部数量准确显示总门店数/总品牌数/总常规食饮数；`existingBrandMap` 同步合并 `manifest` 全部门店与品牌（使 AI 候选的「新增」标记覆盖全库）。
  - **常规食饮分组**：直接合并内置核心常规食饮 + `manifest.regulars`（按 ID/归一化品名去重），秒显完整 1,000 项。
  - **二级门店/品牌页**：点击进入任意门店/品牌时，立即显示核心库中该店已有条目（若有）同时调用 `ensureBrandFoodsLoaded(brand, allCoreFoods)` 拉取其所属单个分片并无缝合并展示；加载中显示轻量骨架态；若断网且分片未缓存且本地无条目，仅展示一行简短错误提示（如 `离线状态下暂无法加载该分片，请联网后重试`），不添加解释性说明文案。
  - **全库搜索**：输入关键词时先同步展示核心库 + `manifest` 命中，同时用 `createLatestRequestGuard()` 触发 `searchCatalogAsync` 异步合入分片结果，丢弃过期乱序结果；空搜索结果保持无底部 `AI 查询“xxx”` 按钮。

- [ ] **步骤 2：改造 `src/components/DietModal.tsx`**

- 无搜索词时的「餐次推荐 / 复用昨日同餐」继续 0ms 同步读 `BUILTIN_FOOD_DB`（核心高频 2,296 条完全覆盖所有推荐池 ID）。
- 有搜索词时：同步给出核心库命中，同时经 `createLatestRequestGuard()` 调用 `searchCatalogAsync(q, { customFoods, coreFoods: BUILTIN_FOOD_DB, mealType })` 异步补全分片搜索结果并按门店/品牌聚合；点击搜索结果中的门店/品牌卡片时直接进入命中商品列表，支持在店内按需加载完整分片。
- 保持空搜索状态下无底部 `AI 查询“xxx”` 按钮。

- [ ] **步骤 3：改造 `src/services/visionService.ts`**

- `lookupFoodByBarcode(rawBarcode, customFoods)` 在 L1 查完 `customFoods` 与 `BUILTIN_FOOD_DB` 后、发起 L2 Open Food Facts 网络请求前，先调用 `await lookupCatalogBarcodeAsync(clean)`（O(1) 查本地条码指针桶 + 拉取单个分片），命中即 0 Token 离线返回；未命中或异常则静默继续走 L2 Open Food Facts 兜底。
- 新增 `searchLocalNutritionTableAsync(query, customFoods)` 供异步调用方查询全量分片库，原有同步 `searchLocalNutritionTable` 保持签名不变。

- [ ] **步骤 4：运行既有全部单测并核对 `tsc -b`**

运行：`npx tsc -b` 与 `node --import ./scripts/register-ts-loader.mjs --test tests/foodCatalogLoader.test.ts tests/visionModel.test.ts`
预期：全部 PASS，0 TypeScript 报错。

- [ ] **步骤 5：Commit**

```bash
git add src/components/FoodLibraryModal.tsx src/components/DietModal.tsx src/services/visionService.ts
git commit -m "feat(ui): integrate sharded food catalog into FoodLibraryModal, DietModal, and barcode lookup"
```

---

### 任务 6：升级全库回归测试、全量审计与最终验证

**文件：**
- 修改：`tests/healthModules.test.ts`

- [ ] **步骤 1：升级 `tests/healthModules.test.ts`**

- 保留对 `BUILTIN_FOOD_DB` 核心库（餐次推荐、置顶、分类、单位、拼音检索、手势与索引条）的全部断言；
- 新增异步全量分片库校验测试（读取 `public/food-data/` 全部 32 分片 + `manifest.json` + 合并核心库）：
  - 断言常规食饮 **= 1,000 项**、品牌好物 **= 1,000 个**、门店精选达到真实数据目标（且满 20 款的门店/品牌数符合构建产物）；
  - 断言既有 12 个大品牌（`山姆 >= 100`、`开市客 >= 100`、`瑞士莲 >= 100`、`乐事 >= 100`、`明治 >= 100`、`日清 >= 100`、`奥利奥 >= 100`、`可口可乐 >= 100`、`雀巢 >= 100`、`麦当劳 >= 50`、`肯德基 >= 25`、`星巴克 >= 80`、`全家/罗森/7-11 >= 50` 等）零退化；
  - 断言全库数万条条目：ID 唯一、归一化品名唯一、条码唯一、含合法中文且无残留日韩假名/谚文、5 大分类 / 13 细分品类 / `g` 与 `ml` 单位 100% 自洽、物理营养自洽（`P+C+F <= 100.5`、`kcal <= 902`、非酒类无全零宏量）；
  - 断言包体门控：`manifest.json` gzip ≤ 120 KB、最大单分片 gzip ≤ 90 KB、全目录总 gzip ≤ 3.5 MB；
  - 断言条码端到端离线查库（如 `6920584471017` 旺仔牛奶与新增 USDA/OFF 条码）0 网络请求命中；
  - 断言空搜索 UI 回归（`FoodLibraryModal.tsx` 与 `DietModal.tsx` 均不含 `AI 查询“`）。

- [ ] **步骤 2：运行全套测试、生产构建与全量审计**

运行：
1. `npm test`
2. `npm run build`
3. `node --import ./scripts/register-ts-loader.mjs scripts/audit-food-library.ts`

预期：
- `npm test` 全部 PASS，0 failures；
- `npm run build` exit 0，且 `dist/assets/food-catalog-*.js` ≤ 350 KB；
- `audit-food-library.ts` 输出 `问题统计 {}`（0 项异常）。

- [ ] **步骤 3：Commit**

```bash
git add tests/healthModules.test.ts
git commit -m "test(catalog): verify full sharded food catalog counts, invariants, and bundle budgets"
```
