import type { CountryCode, MealType } from '../types/health';

export interface CountryReferenceMealPlan {
  title: string;
  items: string[];
  approxKcal: number;
  approxCarbsG: number;
  note: string;
}

type CountryMealPlanMap = Record<CountryCode, Record<MealType, CountryReferenceMealPlan[]>>;

/**
 * 5 国 × 5 餐次每日自动轮换参考套餐（严格贴合各国膳食与稳糖控碳标准，仅供浏览参考、不可点击录入）
 */
const COUNTRY_MEAL_PLANS: CountryMealPlanMap = {
  CN: {
    breakfast: [
      { title: '中式稳糖双蛋白', items: ['水煮鸡蛋 2个', '无糖豆浆 300ml', '煮玉米 半根', '圣女果 100g'], approxKcal: 390, approxCarbsG: 36, note: '粗细搭配，平稳晨间血糖' },
      { title: '全麦燕麦暖胃餐', items: ['纯燕麦片 40g', '全脂纯牛奶 250ml', '水煮蛋 1个', '蓝莓 60g'], approxKcal: 410, approxCarbsG: 46, note: '慢碳全谷，饱腹持久' },
      { title: '家常早点轻控版', items: ['鲜肉包 1个', '咸豆腐脑 1碗', '凉拌黄瓜 100g'], approxKcal: 360, approxCarbsG: 39, note: '先吃蔬菜豆腐再吃包子' },
      { title: '红薯杂粮早餐', items: ['蒸红薯 140g', '水煮蛋 2个', '脱脂牛奶 250ml'], approxKcal: 375, approxCarbsG: 45, note: '低GI主食搭优质蛋白' },
    ],
    lunch: [
      { title: '均衡中式健身碗', items: ['杂粮糙米饭 150g', '白灼大虾 130g', '清炒西兰花 180g', '番茄蛋汤 1碗'], approxKcal: 495, approxCarbsG: 52, note: '先菜后虾最后吃饭' },
      { title: '家常酱牛肉套餐', items: ['白米饭 140g', '酱牛肉 110g', '蒜蓉油麦菜 180g', '凉拌木耳 80g'], approxKcal: 510, approxCarbsG: 48, note: '铁与优质蛋白充足' },
      { title: '清蒸鱼营养午膳', items: ['杂粮饭 150g', '清蒸鲈鱼 150g', '番茄炒蛋 120g', '白灼菜心 150g'], approxKcal: 530, approxCarbsG: 50, note: '低脂高蛋白，午后不犯困' },
      { title: '鸡胸菌菇均衡餐', items: ['二米饭 150g', '手撕鸡胸 130g', '香菇青菜 180g', '豆腐紫菜汤 1碗'], approxKcal: 480, approxCarbsG: 49, note: '膳食纤维丰富，稳住餐后峰' },
    ],
    dinner: [
      { title: '轻碳清蒸晚餐', items: ['贝贝南瓜 140g', '香煎三文鱼 110g', '白灼菠菜 200g'], approxKcal: 415, approxCarbsG: 32, note: '晚间控精制碳水，助眠稳糖' },
      { title: '高纤豆腐虾仁餐', items: ['糙米饭 110g', '虾仁蒸蛋 150g', '老豆腐 120g', '西兰花 160g'], approxKcal: 430, approxCarbsG: 35, note: '植物+海洋双蛋白' },
      { title: '清汤荤素轻晚膳', items: ['蒸山药 150g', '白切鸡去皮 130g', '清炒时蔬 200g'], approxKcal: 405, approxCarbsG: 34, note: '少油少盐，减轻夜间负担' },
      { title: '嫩豆腐牛肉轻餐', items: ['藜麦饭 110g', '瘦牛腱 100g', '菌菇豆腐汤 250ml', '拍黄瓜 120g'], approxKcal: 420, approxCarbsG: 33, note: '先喝清汤吃菜再吃主食' },
    ],
    late_night: [
      { title: '温润低糖助眠杯', items: ['无糖希腊酸奶 120g', '圣女果 60g'], approxKcal: 105, approxCarbsG: 7, note: '碳水<10g，避免夜间血糖飙升' },
      { title: '纯蛋白微宵夜', items: ['水煮鸡蛋 1个', '温脱脂奶 120ml'], approxKcal: 115, approxCarbsG: 6, note: '高饱腹，不扰深睡' },
      { title: '清爽豆腐小碗', items: ['嫩豆腐 120g', '拍黄瓜 100g'], approxKcal: 110, approxCarbsG: 6, note: '几乎零血糖波动' },
      { title: '无糖豆浆轻补给', items: ['热无糖豆浆 250ml', '水煮蛋清 2个'], approxKcal: 112, approxCarbsG: 4, note: '睡前1-2小时内少量饮用' },
    ],
    snack: [
      { title: '低GI坚果茶饮', items: ['原味每日坚果 20g', '无糖乌龙茶 350ml'], approxKcal: 110, approxCarbsG: 6, note: '单次碳水≤15g，健康脂肪酸' },
      { title: '黑巧无糖气爽', items: ['85%黑巧克力 15g', '0糖气泡水 330ml'], approxKcal: 86, approxCarbsG: 4, note: '解馋控糖不升血糖' },
      { title: '高蛋白低卡解馋', items: ['低脂鸡胸肉干 25g', '东方树叶绿茶 1瓶'], approxKcal: 80, approxCarbsG: 2, note: '午后防饥饿，稳住胰岛素' },
      { title: '魔芋低糖小食', items: ['魔芋爽 1小包', '原味巴旦木 15g'], approxKcal: 109, approxCarbsG: 5, note: '注意配水降低钠负荷' },
    ],
  },
  US: {
    breakfast: [
      { title: 'DGA 高蛋白牛油果餐', items: ['炒鸡蛋 2个', '全麦吐司 1片', '牛油果 50g', '黑咖啡 1杯'], approxKcal: 395, approxCarbsG: 28, note: '契合 DGA 2025-2030 高蛋白原型食' },
      { title: '希腊酸奶莓果碗', items: ['无糖希腊酸奶 180g', '蓝莓草莓 100g', '干燕麦 30g', '奇亚籽 10g'], approxKcal: 360, approxCarbsG: 39, note: '高纤维低升糖，精力稳定' },
      { title: '美式火鸡全麦卷', items: ['全麦吐司 2片', '烤火鸡胸肉 80g', '煎蛋 1个', '菠菜番茄'], approxKcal: 420, approxCarbsG: 36, note: '均衡蛋白与慢碳' },
      { title: '燕麦花生酱蛋白碗', items: ['纯燕麦 40g', '脱脂牛奶 250ml', '水煮蛋 2个'], approxKcal: 385, approxCarbsG: 41, note: '零添加糖，规避糖谷物麦片' },
    ],
    lunch: [
      { title: '鸡肉凯撒全食碗', items: ['烤鸡胸 140g', '凯撒沙拉（油醋汁）220g', '藜麦 130g'], approxKcal: 490, approxCarbsG: 36, note: '高蛋白低添加糖' },
      { title: '地中海鹰嘴豆碗', items: ['烤三文鱼 120g', '鹰嘴豆泥 60g', '糙米 120g', '混合绿叶菜'], approxKcal: 540, approxCarbsG: 45, note: '优质脂肪+复合碳水' },
      { title: '全麦金枪鱼三明治', items: ['全麦三明治 1份', '水浸金枪鱼 100g', '小番茄 120g'], approxKcal: 460, approxCarbsG: 42, note: '午间 ADA 稳糖标准份' },
      { title: '轻负担墨西哥卷碗', items: ['烤牛排粒 120g', '糙米黑豆 140g', '牛油果莎莎 80g', '生菜'], approxKcal: 525, approxCarbsG: 44, note: '豆类纤维平缓血糖峰值' },
    ],
    dinner: [
      { title: '香煎牛排芦笋盘', items: ['菲力牛排 140g', '烤土豆 140g', '烤芦笋西兰花 180g'], approxKcal: 470, approxCarbsG: 31, note: '经典美式高蛋白控碳晚餐' },
      { title: '烤鳕鱼时蔬拼盘', items: ['香煎鳕鱼 160g', '蒸红薯 130g', '混合沙拉 180g'], approxKcal: 385, approxCarbsG: 34, note: '低脂清爽，助眠不胀气' },
      { title: '烤鸡腿藜麦餐', items: ['去皮烤鸡腿 140g', '三色藜麦 110g', '烤彩椒蘑菇 180g'], approxKcal: 450, approxCarbsG: 29, note: '晚间控碳防夜间波动' },
      { title: '意式轻油肉酱面', items: ['全麦意面 150g', '瘦牛肉番茄酱 120g', '芝麻菜沙拉 120g'], approxKcal: 480, approxCarbsG: 42, note: '先吃沙拉再吃意面' },
    ],
    late_night: [
      { title: '无糖希腊酸奶杯', items: ['无糖希腊酸奶 120g', '肉桂粉少许'], approxKcal: 92, approxCarbsG: 5, note: 'ADA 夜间控碳 ≤10g' },
      { title: '轻蛋白补给', items: ['水煮鸡蛋清 3个', '黄瓜条 100g'], approxKcal: 90, approxCarbsG: 4, note: '高蛋白零负担' },
      { title: '水浸金枪鱼小份', items: ['水浸金枪鱼 70g', '小番茄 60g'], approxKcal: 95, approxCarbsG: 3, note: '防凌晨血糖反跳' },
      { title: '低脂奶酪配西芹', items: ['原味奶酪 25g', '西芹棒 100g'], approxKcal: 105, approxCarbsG: 3, note: '极低升糖指数' },
    ],
    snack: [
      { title: 'ADA 1份标准坚果', items: ['原味巴旦木 25g', '无糖美式/气泡水'], approxKcal: 145, approxCarbsG: 5, note: '严格遵循单次碳水≤15g' },
      { title: '低糖黑巧组合', items: ['85%瑞士莲黑巧 15g', '无糖可乐 Zero 1听'], approxKcal: 86, approxCarbsG: 4, note: '0糖替饮防游离糖飙升' },
      { title: '风干牛肉干加餐', items: ['风干牛肉干 30g', '无糖绿茶'], approxKcal: 100, approxCarbsG: 4, note: '高蛋白稳糖抗饿' },
      { title: '烤海苔配核桃', items: ['烤海苔 10g', '核桃仁 15g'], approxKcal: 132, approxCarbsG: 6, note: 'Omega-3 与矿物质丰富' },
    ],
  },
  GB: {
    breakfast: [
      { title: '英式热燕麦粥餐', items: ['英式热燕麦粥 250g', '蓝莓 60g', '水煮蛋 1个'], approxKcal: 310, approxCarbsG: 39, note: 'NHS 推荐全谷物燕麦降糖稳脂' },
      { title: '茄汁焗豆全麦餐', items: ['茄汁焗豆 140g', '全麦吐司 2片', '水煮蛋 1个', '烤番茄'], approxKcal: 405, approxCarbsG: 51, note: '豆类膳食纤维平缓吸收' },
      { title: '熏三文鱼全麦吐司', items: ['三文鱼 80g', '全麦吐司 2片', '炒蛋 1个', '黑咖啡'], approxKcal: 430, approxCarbsG: 33, note: '高 Omega-3 与优质蛋白' },
      { title: '酸奶全麦轻早茶', items: ['无糖酸奶 160g', '纯燕麦 35g', '猕猴桃 1个'], approxKcal: 325, approxCarbsG: 42, note: '零游离糖，符合 Eatwell Guide' },
    ],
    lunch: [
      { title: '英式烤鸡时蔬盘', items: ['烤鸡胸 140g', '烤土豆 160g', '西兰花豌豆 180g'], approxKcal: 455, approxCarbsG: 42, note: 'Eatwell 蔬菜占餐盘三分之一' },
      { title: '全麦鸡肉沙拉盒', items: ['全麦三明治 180g', '混合绿叶菜 150g', '苹果 1个'], approxKcal: 460, approxCarbsG: 58, note: '复合碳水稳住下午精力' },
      { title: '金枪鱼焗土豆餐', items: ['烤土豆 180g', '水浸金枪鱼 110g', '沙拉蔬菜 150g'], approxKcal: 365, approxCarbsG: 38, note: '高蛋白低饱和脂肪' },
      { title: '扁豆蔬菜浓汤餐', items: ['红扁豆时蔬汤 300ml', '全麦面包 70g', '水煮虾 100g'], approxKcal: 445, approxCarbsG: 50, note: '植物蛋白+海鲜双平衡' },
    ],
    dinner: [
      { title: '烤三文鱼豌豆盘', items: ['香煎三文鱼 130g', '蒸红薯 140g', '青豆西兰花 180g'], approxKcal: 475, approxCarbsG: 40, note: '富含深海鱼油与高纤蔬菜' },
      { title: '清烤瘦牛肉晚餐', items: ['烤瘦牛肉 130g', '烤胡萝卜土豆 160g', '炒菠菜 160g'], approxKcal: 445, approxCarbsG: 35, note: '控盐 ≤6g/日，清淡稳糖' },
      { title: '鳕鱼时蔬轻晚餐', items: ['烤鳕鱼柳 160g', '糙米 120g', '番茄黄瓜沙拉 180g'], approxKcal: 370, approxCarbsG: 36, note: '避开油炸炸鱼薯条的高油高碳' },
      { title: '蘑菇鸡排轻食盘', items: ['煎鸡排 130g', '烤口蘑芦笋 200g', '藜麦 120g'], approxKcal: 430, approxCarbsG: 32, note: '低GI晚间碳水，防睡前飙升' },
    ],
    late_night: [
      { title: '温脱脂奶轻杯', items: ['热脱脂牛奶 200ml', '核桃 10g'], approxKcal: 135, approxCarbsG: 10, note: '碳水严格 ≤10g' },
      { title: '希腊酸奶小份', items: ['无糖希腊酸奶 120g', '黄瓜切片 80g'], approxKcal: 105, approxCarbsG: 7, note: '舒缓轻负担' },
      { title: '水煮蛋夜补', items: ['水煮蛋 1个', '无糖红茶（脱脂奶少许）'], approxKcal: 90, approxCarbsG: 3, note: '稳住夜间血糖曲线' },
      { title: '低脂奶酪配小番茄', items: ['切达奶酪 20g', '圣女果 80g'], approxKcal: 100, approxCarbsG: 4, note: '高饱腹低升糖' },
    ],
    snack: [
      { title: 'NHS 控糖茶歇', items: ['原味坚果 25g', '无糖红茶/乌龙茶'], approxKcal: 136, approxCarbsG: 8, note: '严格控制每日游离糖' },
      { title: '消化饼轻控份', items: ['全麦消化饼 20g', '不加糖拿铁 250ml'], approxKcal: 195, approxCarbsG: 15, note: '恰好贴合 15g 单次碳水线' },
      { title: '黑巧气泡水', items: ['85%黑巧 15g', '无糖气泡水 330ml'], approxKcal: 86, approxCarbsG: 4, note: '避免饼干蛋糕导致过山车' },
      { title: '高纤低糖加餐', items: ['盐焗开心果 25g', '无糖绿茶'], approxKcal: 140, approxCarbsG: 7, note: '营养密度高且稳糖' },
    ],
  },
  JP: {
    breakfast: [
      { title: '和风纳豆定食', items: ['玄米糙米饭 130g', '日式纳豆 1盒', '味噌汤 1碗', '水煮蛋 1个'], approxKcal: 365, approxCarbsG: 43, note: '晨间适度前移碳水，发酵大豆稳糖' },
      { title: '盐烤三文鱼早膳', items: ['三文鱼 90g', '米饭 130g', '白灼菠菜 120g', '味噌汤 1碗'], approxKcal: 415, approxCarbsG: 41, note: 'JDS 推荐：先汤菜鱼再吃饭' },
      { title: '豆腐玉子轻朝食', items: ['老豆腐 150g', '玉子烧 80g', '全麦吐司 1片', '无糖豆浆 200ml'], approxKcal: 380, approxCarbsG: 31, note: '高植物蛋白，低饱和脂肪' },
      { title: '饭团蛋白均衡餐', items: ['金枪鱼饭团 1个', '水煮蛋 1个', '无糖希腊酸奶 120g', '小番茄'], approxKcal: 390, approxCarbsG: 44, note: '便捷不升糖飙峰' },
    ],
    lunch: [
      { title: '日式荞麦冷面定食', items: ['低GI荞麦面 220g', '白灼虾 100g', '盐水毛豆 80g', '凉拌海带丝'], approxKcal: 460, approxCarbsG: 56, note: '荞麦面低升糖，先吃毛豆和虾' },
      { title: '三文鱼刺身玄米碗', items: ['三文鱼金枪鱼刺身 130g', '糙米饭 150g', '西兰花 150g', '味噌汤'], approxKcal: 475, approxCarbsG: 44, note: '深海鱼脂 + 慢碳玄米' },
      { title: '日式照烧鸡排定食', items: ['去皮鸡腿排 130g', '白米饭 150g', '卷心菜丝 160g', '味噌汤'], approxKcal: 505, approxCarbsG: 49, note: 'Vege-first 先吃卷心菜丝' },
      { title: '关东煮轻控午餐', items: ['关东煮（萝卜/鸡蛋/魔芋/豆腐）350g', '金枪鱼饭团 1个'], approxKcal: 430, approxCarbsG: 48, note: '控汤少钠，魔芋增饱腹' },
    ],
    dinner: [
      { title: 'JDS 晚间减碳刺身餐', items: ['三文鱼刺身 130g', '冷豆腐 150g', '盐水毛豆 100g', '白灼菠菜 150g'], approxKcal: 420, approxCarbsG: 18, note: '符合 JDS 晚餐减碳稳夜间血糖理念' },
      { title: '清蒸鳕鱼味噌膳', items: ['鳕鱼柳 150g', '玄米饭 100g', '菌菇味噌汤 200ml', '拍黄瓜 120g'], approxKcal: 335, approxCarbsG: 32, note: '低脂低糖，清爽易消化' },
      { title: '鸡胸蔬菜锅', items: ['鸡胸肉 130g', '白菜香菇豆腐 300g', '杂粮饭 90g'], approxKcal: 395, approxCarbsG: 29, note: '高纤维慢吸收' },
      { title: '秋刀鱼/鲈鱼和风盘', items: ['烤鱼 130g', '蒸南瓜 120g', '海带嫩豆腐汤 200ml'], approxKcal: 360, approxCarbsG: 26, note: '控盐 <6g/日，晚间轻松无负担' },
    ],
    late_night: [
      { title: '热味噌豆腐汤', items: ['低盐味噌汤 200ml', '嫩豆腐 100g'], approxKcal: 115, approxCarbsG: 7, note: '暖胃且碳水 <10g' },
      { title: '毛豆茶碗蒸', items: ['盐水毛豆 60g', '鸡蛋羹 100g'], approxKcal: 130, approxCarbsG: 7, note: '拒绝深夜拉面防血糖骤升' },
      { title: '冷豆腐海苔小碟', items: ['冷豆腐 120g', '烤海苔 5g'], approxKcal: 105, approxCarbsG: 4, note: '极低升糖，护睡眠' },
      { title: '无糖豆乳配煮蛋', items: ['无糖豆浆 200ml', '水煮蛋 1个'], approxKcal: 134, approxCarbsG: 4, note: '高蛋白零精制碳水' },
    ],
    snack: [
      { title: '伊藤园绿茶坚果', items: ['无糖绿茶 500ml', '原味巴旦木 20g'], approxKcal: 116, approxCarbsG: 4, note: '严格贴合日式加餐 ≤12g 碳水' },
      { title: '烤海苔黑巧组合', items: ['烤海苔脆片 10g', '85%黑巧 15g'], approxKcal: 120, approxCarbsG: 7, note: '低糖高矿物质' },
      { title: '无糖乌龙配鱼干', items: ['三得利无糖乌龙茶 1瓶', '鸡胸肉干 25g'], approxKcal: 80, approxCarbsG: 2, note: '零糖零血糖波动' },
      { title: '坚果轻茶歇', items: ['原味核桃 15g', '黑乌龙茶 350ml'], approxKcal: 98, approxCarbsG: 2, note: '抗氧化与稳糖兼顾' },
    ],
  },
  KR: {
    breakfast: [
      { title: '韩式杂谷蛋白朝食', items: ['糙米杂粮饭 130g', '水煮蛋 2个', '辣白菜 50g', '嫩豆腐汤 200ml'], approxKcal: 405, approxCarbsG: 41, note: 'KDA 推荐定时定量杂谷控糖' },
      { title: '牛油果全麦蛋吐司', items: ['全麦吐司 2片', '鸡蛋 1个', '牛油果 60g', '冰美式 1杯'], approxKcal: 410, approxCarbsG: 37, note: '健康脂肪延缓糖分吸收' },
      { title: '希腊酸奶莓果碗', items: ['无糖希腊酸奶 180g', '香蕉 半根', '蓝莓 60g', '纯燕麦 25g'], approxKcal: 335, approxCarbsG: 39, note: '肠道益生菌与低GI碳水' },
      { title: '红薯牛奶双蛋餐', items: ['蒸红薯 140g', '水煮蛋 2个', '脱脂牛奶 250ml'], approxKcal: 375, approxCarbsG: 45, note: '韩式健康轻食经典搭配' },
    ],
    lunch: [
      { title: '低GI杂谷石锅拌饭', items: ['杂粮石锅拌饭（少辣酱）320g', '煎蛋 1个', '海带汤 1碗'], approxKcal: 495, approxCarbsG: 58, note: '减少甜辣酱用量，先吃蔬菜小菜' },
      { title: '韩式烤牛肉包菜餐', items: ['韩式烤瘦牛肉 140g', '生菜紫苏叶 120g', '糙米饭 140g', '泡菜 50g'], approxKcal: 490, approxCarbsG: 45, note: '蔬菜包肉吃，延缓胃排空' },
      { title: '海鲜嫩豆腐锅定食', items: ['海鲜嫩豆腐汤 350g', '杂粮饭 150g', '凉拌菠菜豆芽 140g'], approxKcal: 465, approxCarbsG: 47, note: '高蛋白热汤暖胃稳糖' },
      { title: '韩式参鸡汤轻午膳', items: ['参鸡汤（去皮少糯米）380g', '辣白菜 50g', '黄瓜条 100g'], approxKcal: 440, approxCarbsG: 30, note: '2025 KDRIs 蛋白与均衡碳水' },
    ],
    dinner: [
      { title: '鸡胸杂菜沙拉碗', items: ['烤鸡胸肉 140g', '糙米饭 110g', '韩式凉拌菠菜西葫芦 200g'], approxKcal: 425, approxCarbsG: 34, note: '晚餐轻碳低钠，防夜间水肿飙糖' },
      { title: '烤青花鱼豆腐餐', items: ['烤青花鱼/三文鱼 120g', '嫩豆腐 150g', '杂粮饭 100g', '生菜'], approxKcal: 455, approxCarbsG: 30, note: '富含 DHA/EPA，平稳餐后血糖' },
      { title: '大酱汤瘦肉轻晚餐', items: ['大酱豆腐汤 300g', '白灼虾 120g', '蒸红薯 120g'], approxKcal: 385, approxCarbsG: 36, note: '避免甜辣炸鸡与高碳年糕' },
      { title: '牛肉蔬菜卷轻餐', items: ['瘦牛肉 120g', '大量生菜彩椒菌菇 240g', '藜麦饭 100g'], approxKcal: 410, approxCarbsG: 28, note: 'KDA 标准低血糖负荷晚餐' },
    ],
    late_night: [
      { title: '海鲜嫩豆腐清汤', items: ['海鲜嫩豆腐汤（不配饭）250g'], approxKcal: 135, approxCarbsG: 7, note: '远离炸鸡炒年糕，碳水 ≤10g' },
      { title: '希腊酸奶小杯', items: ['无糖希腊酸奶 120g', '小番茄 60g'], approxKcal: 105, approxCarbsG: 7, note: '睡前轻负担稳血糖' },
      { title: '水煮蛋无糖豆乳', items: ['水煮蛋 1个', '无糖豆浆 200ml'], approxKcal: 134, approxCarbsG: 4, note: '高蛋白抗夜饿' },
      { title: '毛豆海苔轻宵夜', items: ['盐水毛豆 80g', '烤海苔 5g'], approxKcal: 115, approxCarbsG: 9, note: '植物蛋白不扰眠' },
    ],
    snack: [
      { title: 'KDA 15g内控糖加餐', items: ['原味巴旦木 25g', '无糖冰美式/气泡水'], approxKcal: 145, approxCarbsG: 5, note: '两餐间单次碳水 ≤15g' },
      { title: '烤海苔鸡胸脆', items: ['烤海苔 10g', '鸡胸肉干 25g'], approxKcal: 114, approxCarbsG: 6, note: '高蛋白防下午血糖低谷' },
      { title: '黑巧零度可乐', items: ['85%黑巧 15g', '百事无糖青柠 1听'], approxKcal: 86, approxCarbsG: 4, note: '解馋且不升血糖' },
      { title: '每日坚果茶歇', items: ['混合每日坚果 25g', '无糖乌龙茶 350ml'], approxKcal: 136, approxCarbsG: 8, note: '均衡优质脂肪' },
    ],
  },
};

/**
 * 根据当前日期 + 国家 + 餐次确定性轮换今日推荐参考套餐（每日自动刷新，不可点击添加）
 */
export function getDailyCountryMealPlan(
  countryCode: CountryCode,
  mealType: MealType,
  dateStr: string
): CountryReferenceMealPlan {
  const list = COUNTRY_MEAL_PLANS[countryCode]?.[mealType] ?? COUNTRY_MEAL_PLANS.CN[mealType];
  // 将日期字符串转为稳定日序号，确保每天自动切换一套新套餐
  let hash = 0;
  const seedStr = `${dateStr}-${countryCode}-${mealType}`;
  for (let i = 0; i < seedStr.length; i++) {
    hash = (hash * 31 + seedStr.charCodeAt(i)) >>> 0;
  }
  return list[hash % list.length];
}
