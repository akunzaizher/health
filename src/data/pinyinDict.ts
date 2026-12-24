import type { FoodItem } from '../types/health';
import { getImeCandidateBoost } from '../services/imeFreqStore';
import { getLoadedPinyinDict } from '../services/imeAssetLoader';
export {
  recognizeHandwriting as recognizeHandwritingStrokes,
  type HandStroke,
  type StrokePoint,
} from './handwritingEngine';

export interface ImeCandidateItem {
  text: string;
  /** 该候选消费了当前拼音/9键缓冲前多少位；小于缓冲总长时进入逐字预选态（如 mala 选“麻” -> 麻la） */
  consumedLen: number;
}

/**
 * 常用汉字与全球饮食/食材/零食高频拼音映射表（离线零延迟，支持全拼、首字母与 9 键 T9 检索）
 */
export const PINYIN_CHAR_MAP: Record<string, string> = {
  a: '阿啊腌',
  ai: '矮艾爱哎',
  an: '安暗按鹌岸',
  ang: '昂',
  ao: '奥澳熬傲凹',
  ba: '巴芭八拔吧把爸鲅霸',
  bai: '白百摆柏拜败',
  ban: '拌班板半伴办斑版',
  bang: '棒帮榜绑膀',
  bao: '包鲍薄饱宝保爆抱堡剥',
  bei: '贝北杯倍备焙被背悲',
  ben: '本奔笨',
  beng: '蹦崩',
  bi: '碧比笔必毕闭避鼻荸',
  bian: '扁便边变编遍',
  biao: '标表',
  bie: '别憋鳖',
  bin: '冰宾滨槟',
  bing: '饼冰兵并病',
  bo: '菠波薄播伯博勃脖',
  bu: '布补部步不捕',
  ca: '擦',
  cai: '菜彩采才财猜',
  can: '餐参蚕残惨灿',
  cang: '苍仓藏',
  cao: '草糙曹槽炒',
  ce: '侧测策',
  ceng: '层曾',
  cha: '茶叉查擦插差茶',
  chai: '柴拆',
  chan: '产缠馋蝉',
  chang: '肠常长场厂尝畅鲳',
  chao: '炒超朝潮巢',
  che: '车扯彻撤',
  chen: '陈晨沉衬橙',
  cheng: '橙成城程盛称乘撑',
  chi: '吃翅池迟持尺赤齿',
  chong: '冲充虫重崇',
  chou: '臭抽稠愁筹',
  chu: '初出厨除楚处储触',
  chuan: '串川穿船传喘',
  chuang: '窗床创闯',
  chui: '吹锤垂',
  chun: '春纯唇醇椿',
  chuo: '戳',
  ci: '茨糍次此刺瓷词慈辞',
  cong: '葱从丛聪',
  cou: '凑',
  cu: '醋粗促簇',
  cuan: '汆窜',
  cui: '脆翠催粹',
  cun: '村存寸',
  cuo: '搓错措',
  da: '大达打搭答',
  dai: '带袋代待呆戴',
  dan: '蛋淡单担丹胆但弹',
  dang: '当挡党荡',
  dao: '刀岛倒到道稻导',
  de: '德的得',
  deng: '灯等登凳',
  di: '地低底弟第帝滴迪',
  dian: '点典店电垫淀粉',
  diao: '雕钓调掉',
  die: '蝶碟叠跌',
  ding: '丁顶定订钉',
  diu: '丢',
  dong: '冬东冻动懂洞董',
  dou: '豆兜斗抖陡逗',
  du: '肚度独毒读堵督',
  duan: '短段端断锻',
  dui: '堆对队兑',
  dun: '炖顿吨蹲盾',
  duo: '多朵躲夺剁',
  e: '鹅饿额恶阿俄',
  en: '恩',
  er: '耳二儿尔饵',
  fa: '法发乏罚阀',
  fan: '饭番翻凡烦反范贩',
  fang: '方防房仿访放芳',
  fei: '鲱肥菲飞啡非肺费沸废',
  fen: '粉芬分份纷盆奋愤',
  feng: '风凤蜂枫丰封峰锋缝',
  fo: '佛',
  fou: '否',
  fu: '腐福富副复服浮扶付负辅府',
  ga: '咖嘎',
  gai: '盖改概钙',
  gan: '干甘柑肝感杆橄敢赶',
  gang: '港刚钢缸杠',
  gao: '糕高膏搞告稿',
  ge: '鸽蛤哥割歌格隔个各葛',
  gei: '给',
  gen: '根跟',
  geng: '羹更耕梗',
  gong: '公功工供宫弓共贡',
  gou: '枸狗够构购勾',
  gu: '菇谷骨古固故鼓瓜顾雇',
  gua: '瓜刮挂寡',
  guai: '怪乖拐',
  guan: '罐关观官馆管贯灌',
  guang: '光广逛',
  gui: '桂龟归规贵柜鳜',
  gun: '滚棍',
  guo: '果锅国过裹郭',
  ha: '哈蛤虾',
  hai: '海还害孩骇',
  han: '汉韩含寒涵汗旱焊',
  hang: '行航杭',
  hao: '好号豪毫耗浩蚝',
  he: '和喝河合荷核盒黑褐赫',
  hei: '黑嘿',
  hen: '很狠恨痕',
  heng: '横恒衡',
  hong: '红烘虹洪宏鸿',
  hou: '后候厚猴喉',
  hu: '胡糊湖虎壶护互户呼',
  hua: '花华滑化画话划桦',
  huai: '怀淮坏',
  huan: '欢还环缓换患唤',
  huang: '黄皇荒慌晃磺',
  hui: '会回灰挥辉汇惠绘烩茴',
  hun: '馄荤混婚魂',
  huo: '火活伙或货获霍',
  ji: '鸡鲫基机积极集级急即挤几己记季剂既寄技纪',
  jia: '加家佳嘉夹茄假价架嫁驾',
  jian: '煎坚尖间减检简剪见件建健剑箭碱',
  jiang: '姜酱江浆将讲奖降',
  jiao: '饺椒蕉焦交郊胶嚼较教叫觉角脚',
  jie: '芥结节接街洁解姐借介界戒',
  jin: '金筋斤今津紧锦进近劲浸尽',
  jing: '精京惊经晶景警净静镜敬',
  jiong: '窘',
  jiu: '韭酒九久就旧救究',
  ju: '橘菊焗居局举矩句巨聚具拒',
  juan: '卷娟捐倦',
  jue: '决绝觉掘爵',
  jun: '菌军均君俊',
  ka: '咖卡喀',
  kai: '开凯慨',
  kan: '看砍刊堪',
  kang: '康抗糠',
  kao: '烤考靠',
  ke: '可克科壳颗客刻课渴咳',
  ken: '肯啃垦',
  keng: '坑',
  kong: '空控恐孔',
  kou: '口扣叩',
  ku: '苦枯库裤酷哭',
  kua: '夸跨挎',
  kuai: '块快筷会',
  kuan: '宽款',
  kuang: '矿狂框况',
  kui: '葵亏愧',
  kun: '昆困捆',
  kuo: '扩阔括',
  la: '辣拉腊啦喇',
  lai: '莱来赖',
  lan: '蓝兰拦栏篮览懒烂',
  lang: '狼郎浪朗廊',
  lao: '老捞劳牢酪落',
  le: '了乐勒',
  lei: '类雷累泪蕾',
  leng: '冷棱',
  li: '里理梨栗荔藜李礼力利立粒历例丽',
  lian: '莲连联廉脸练炼恋链',
  liang: '凉粮良两亮量辆',
  liao: '料聊疗辽',
  lie: '列烈猎裂',
  lin: '林淋临邻磷',
  ling: '零菱灵铃领令另岭',
  liu: '流留刘六陆榴柳',
  long: '龙笼隆拢',
  lou: '楼漏露篓',
  lu: '路露绿卤鲈芦鲁陆鹿炉录滤',
  lv: '绿驴铝滤律旅屡履率',
  luan: '卵乱',
  lue: '略掠',
  lun: '轮伦论',
  luo: '螺罗萝萝卜落络洛骆',
  ma: '吗妈马麻码玛骂',
  mai: '麦买卖迈脉埋',
  man: '满慢鳗馒漫蛮曼',
  mang: '芒忙盲茫',
  mao: '毛猫茅帽貌贸茂冒',
  me: '么',
  mei: '没美每梅莓妹眉煤酶',
  men: '们门焖闷',
  meng: '蒙猛梦萌盟',
  mi: '米蜜猕迷谜密秘觅',
  mian: '面棉眠免勉绵',
  miao: '苗秒妙描庙',
  mie: '灭',
  min: '民敏皿',
  ming: '明名鸣命铭',
  mo: '磨蘑馍模膜末莫墨摸抹魔',
  mou: '某谋',
  mu: '木母牡慕幕牧目穆',
  na: '那拿哪纳呐钠',
  nai: '奶耐奈乃',
  nan: '南男难楠',
  nang: '囊馕',
  nao: '脑闹恼',
  ne: '呢',
  nei: '内',
  nen: '嫩',
  neng: '能',
  ni: '你尼泥拟逆腻妮倪',
  nian: '年粘黏念碾',
  niang: '酿娘',
  niao: '鸟尿',
  nie: '捏镍',
  nin: '您',
  ning: '柠宁凝拧',
  niu: '牛扭纽钮',
  nong: '浓农弄',
  nu: '努怒奴',
  nv: '女',
  nuan: '暖',
  nuo: '糯诺挪',
  o: '哦喔',
  ou: '藕欧偶呕',
  pa: '扒怕爬趴帕',
  pai: '排拍牌派',
  pan: '盘拌攀判盼',
  pang: '胖旁庞螃',
  pao: '泡炮跑抛袍',
  pei: '培配佩赔陪',
  pen: '盆喷',
  peng: '烹膨蓬棚朋碰捧',
  pi: '皮披啤批匹脾疲辟',
  pian: '片偏篇骗',
  piao: '飘漂票',
  pie: '撇',
  pin: '品拼贫频聘',
  ping: '苹平评瓶屏凭',
  po: '婆破坡泼颇魄',
  pou: '剖',
  pu: '葡普铺扑朴蒲谱',
  qi: '奇七旗起企启气汽器齐期奇戚脐',
  qia: '恰卡掐',
  qian: '千签牵铅前钱潜浅欠嵌',
  qiang: '强枪墙腔抢呛',
  qiao: '巧荞桥敲乔翘壳',
  qie: '茄切且怯',
  qin: '芹禽亲勤琴侵沁',
  qing: '青清轻倾晴情请庆氢',
  qiong: '穷琼',
  qiu: '秋球求丘',
  qu: '曲去取区驱趣趋',
  quan: '全泉圈拳劝券',
  que: '雀缺却确',
  qun: '群裙',
  ran: '然燃染',
  rang: '让瓤壤',
  rao: '绕扰',
  re: '热惹',
  ren: '人仁任认忍韧',
  reng: '扔仍',
  ri: '日',
  rong: '融荣容溶绒蓉',
  rou: '肉柔揉',
  ru: '如入乳茹儒',
  ruan: '软阮',
  rui: '瑞锐蕊',
  run: '润闰',
  ruo: '若弱',
  sa: '撒萨洒',
  sai: '赛塞鳃',
  san: '三散伞',
  sang: '桑嗓丧',
  sao: '扫骚嫂',
  se: '色涩瑟',
  sen: '森',
  sha: '沙莎砂鲨杀刹傻厦',
  shai: '晒筛',
  shan: '山扇杉衫善膳删闪陕',
  shang: '上商伤赏尚',
  shao: '少烧勺梢稍哨',
  she: '舌蛇舍设社射涉摄',
  shen: '什身深参申伸神审肾甚渗',
  sheng: '生圣升声胜盛剩省',
  shi: '是时食十实事市世试柿士师狮湿诗石识史使始式室饰适释',
  shou: '手瘦收守首受授寿兽售',
  shu: '薯蔬叔舒疏熟暑鼠属术束树竖数述',
  shua: '刷耍',
  shuai: '摔帅甩衰',
  shuan: '涮栓',
  shuang: '双爽霜',
  shui: '水睡税谁',
  shun: '顺瞬',
  shuo: '说硕烁',
  si: '丝司私思斯撕死四寺似饲',
  song: '松送宋颂',
  sou: '搜艘',
  su: '素苏酥速宿塑俗诉肃',
  suan: '酸蒜算',
  sui: '碎岁随虽穗髓',
  sun: '笋孙损',
  suo: '所缩锁索',
  ta: '他她它塔踏塌',
  tai: '太台态泰抬胎苔',
  tan: '碳炭摊滩坛谈弹坦叹探',
  tang: '汤糖烫堂唐躺',
  tao: '桃淘萄讨套逃陶',
  te: '特',
  teng: '藤腾疼',
  ti: '体提题蹄替梯剔',
  tian: '天甜田添填',
  tiao: '条调挑跳',
  tie: '铁贴帖',
  ting: '听厅停庭挺',
  tong: '同通铜童桶筒统痛',
  tou: '头偷投透',
  tu: '土吐兔图徒途涂突',
  tuan: '团',
  tui: '腿推退',
  tun: '吞屯饨豚臀',
  tuo: '托脱拖妥拓',
  wa: '娃蛙挖瓦袜',
  wai: '外歪',
  wan: '晚碗丸弯湾完玩万腕',
  wang: '王网往望旺忘汪',
  wei: '为味微位未胃威维唯围伟伪尾纬卫喂慰',
  wen: '温文闻纹稳问吻',
  weng: '翁嗡',
  wo: '我卧握窝蜗沃',
  wu: '无五午物乌吴武舞务误雾屋污捂',
  xi: '西希稀吸息悉惜溪锡袭洗喜戏细系',
  xia: '虾夏下吓峡狭辖霞',
  xian: '鲜咸仙纤先掀闲贤弦显险现县限线献馅',
  xiang: '香香蕉乡箱相厢详祥享响想向象项像橡',
  xiao: '小宵消硝销削效笑校晓孝',
  xie: '蟹鞋斜协携写血谢泄卸屑',
  xin: '新心辛欣薪信芯',
  xing: '星腥兴行形型醒杏性姓幸',
  xiong: '胸雄熊兄',
  xiu: '修休羞秀袖绣锈',
  xu: '须需虚徐许序续绪蓄',
  xuan: '宣玄选旋悬',
  xue: '鳕雪血学穴削',
  xun: '熏寻巡询旬训迅讯',
  ya: '鸭芽压牙押哑雅亚压',
  yan: '盐燕烟腌颜研严岩延沿炎眼演验艳厌宴咽',
  yang: '羊洋扬阳杨养氧仰样',
  yao: '腰药要咬摇遥窑邀耀',
  ye: '椰叶野夜液业爷也页',
  yi: '一薏意益艺易异义议忆亿译仪宜移遗乙已以倚椅衣医依伊',
  yin: '饮银音阴因引隐印',
  ying: '鹰樱英婴应营迎盈影硬映',
  yong: '用拥永勇泳涌',
  you: '有又油柚优悠由游友右幼诱',
  yu: '鱼于与语玉芋玉米余渔愉宇羽雨预育御遇愈浴域',
  yuan: '圆元原园源员缘远院愿',
  yue: '月越约悦阅跃',
  yun: '云匀晕韵运蕴',
  za: '杂扎砸',
  zai: '在再载仔灾栽',
  zan: '赞咱暂',
  zang: '脏藏葬',
  zao: '早枣糟造燥噪',
  ze: '则责泽择',
  zei: '贼',
  zen: '怎',
  zeng: '增赠曾',
  zha: '炸榨扎渣眨闸',
  zhai: '斋摘窄宅债',
  zhan: '蘸沾粘展占战站栈',
  zhang: '章张掌涨丈账障胀',
  zhao: '找照招朝爪召兆赵',
  zhe: '这着折遮哲者浙蔗',
  zhen: '珍真针侦镇阵振诊',
  zheng: '蒸正整争征挣政症证郑',
  zhi: '芝汁脂支枝织知肢直值植职指纸止只旨至志制治质置智',
  zhong: '中忠钟终种肿众重',
  zhou: '粥周州洲舟轴昼皱',
  zhu: '猪煮竹珠株诸逐主柱助注住祝著筑铸',
  zhua: '抓爪',
  zhuai: '拽',
  zhuan: '专砖转赚撰',
  zhuang: '装壮状撞庄桩',
  zhui: '追锥坠缀',
  zhun: '准',
  zhuo: '桌捉卓酌琢',
  zi: '紫子仔籽资姿滋字自渍',
  zong: '粽棕宗综总纵',
  zou: '走奏',
  zu: '足租族阻组祖',
  zuan: '钻',
  zui: '最嘴醉罪',
  zun: '尊遵',
  zuo: '作做坐座左佐昨',
};

// 单字母声母高频首选单字表（例如输入 n 时优先给出 牛、奶、你、尼、能 等常用单字）
const INITIAL_TOP_CHARS: Record<string, string> = {
  a: '阿啊爱安按矮艾奥澳腌鹌',
  b: '不白包把饼菠冰百本北杯备拌半保饱薄帮棒巴鲅',
  c: '菜餐茶炒草醋葱脆糙橙草莓参粗纯苍藏吃出常长',
  d: '的蛋豆大到炖冬地多点对带低淡单度动短袋道',
  e: '鹅二儿耳饿额恶恩阿俄',
  f: '饭粉鱼鲱肥番方分风腐发法房仿放非菲啡肺沸',
  g: '果锅个高瓜干鸡菇谷骨糕感柑甘鸽蛤光广贵桂',
  h: '好和喝红黄海黑花胡火河荷合核盒很厚后欢还',
  i: '一已以意艺易衣医',
  j: '鸡加家鸡蛋煎姜酱饺椒蕉芥金精韭橘菌就进今',
  k: '可烤开看康克科苦快宽空口咖卡',
  l: '蓝兰辣来老乐了冷梨栗莲凉料林零流龙卤鲈绿螺',
  m: '吗没面米麦美每门们嘛蜜苗民明磨木母麻马妈满慢芒',
  n: '牛奶你尼能那南拿年难女泥柠嫩浓糯暖内宁农',
  o: '藕哦欧偶喔',
  p: '苹排盘泡培烹皮片品婆葡普胖怕爬拍牌',
  q: '青清轻奇千强巧茄芹秋去全雀群起气前钱浅',
  r: '肉人热仁然让乳软瑞润若日融荣',
  s: '水是食三酸蒜笋色沙山烧生薯素松搜散扫桑',
  t: '汤糖甜天条铁听同头土团腿推托他她它太台碳桃特',
  u: '五午无乌物',
  v: '绿女鱼',
  w: '我晚碗味温王外为无五午物网往望胃微文稳问',
  x: '西鲜香小虾蟹新星胸修须选鳕熏下夏咸先现想笑谢',
  y: '鱼羊油一盐燕腰椰饮鹰用圆月云鸭芽亚炎养药夜',
  z: '早枣猪煮粥蒸炸芝汁脂紫粽走足最作做在再这真中',
};

// 高频日常沟通 + 饮食/健康双字与多字词组（含同音常用写法如 西蓝花/西兰花）
const EXTRA_FOOD_PHRASES: Array<{ text: string; py?: string }> = [
  // 日常高频问候与通用词
  { text: '你好', py: 'nihao' },
  { text: '您好', py: 'ninhao' },
  { text: '泥嚎', py: 'nihao' },
  { text: '你好吗', py: 'nihaoma' },
  { text: '谢谢', py: 'xiexie' },
  { text: '可以', py: 'keyi' },
  { text: '什么', py: 'shenme' },
  { text: '没有', py: 'meiyou' },
  { text: '今天', py: 'jintian' },
  { text: '明天', py: 'mingtian' },
  { text: '昨天', py: 'zuotian' },
  { text: '早上', py: 'zaoshang' },
  { text: '中午', py: 'zhongwu' },
  { text: '晚上', py: 'wanshang' },
  { text: '早餐', py: 'zaocan' },
  { text: '午餐', py: 'wucan' },
  { text: '晚餐', py: 'wancan' },
  { text: '宵夜', py: 'xiaoye' },
  { text: '零食', py: 'lingshi' },
  { text: '健康', py: 'jiankang' },
  { text: '运动', py: 'yundong' },
  { text: '减肥', py: 'jianfei' },
  { text: '减脂', py: 'jianzhi' },
  { text: '增肌', py: 'zengji' },
  { text: '跑步', py: 'paobu' },
  { text: '慢跑', py: 'manpao' },
  { text: '快走', py: 'kuaizou' },
  { text: '散步', py: 'sanbu' },
  { text: '游泳', py: 'youyong' },
  { text: '骑行', py: 'qixing' },
  { text: '跳绳', py: 'tiaosheng' },
  { text: '深蹲', py: 'shendun' },
  { text: '卧推', py: 'wotui' },
  { text: '硬拉', py: 'yingla' },
  { text: '平板支撑', py: 'pingbanzhicheng' },
  { text: '饮水', py: 'yinshui' },
  { text: '喝水', py: 'heshui' },
  { text: '睡眠', py: 'shuimian' },
  { text: '体重', py: 'tizhong' },
  { text: '体脂', py: 'tizhi' },
  { text: '腰围', py: 'yaowei' },
  { text: '热量', py: 'reliang' },
  { text: '蛋白', py: 'danbai' },
  { text: '蛋白质', py: 'danbaizhi' },
  { text: '碳水', py: 'tanshui' },
  { text: '脂肪', py: 'zhifang' },
  { text: '低脂', py: 'dizhi' },
  { text: '无糖', py: 'wutang' },
  { text: '脱脂', py: 'tuozhi' },
  { text: '全麦', py: 'quanmai' },
  { text: '清淡', py: 'qingdan' },
  { text: '少油', py: 'shaoyou' },
  { text: '少盐', py: 'shaoyan' },
  { text: '好吃', py: 'haochi' },
  { text: '喜欢', py: 'xihuan' },
  { text: '推荐', py: 'tuijian' },
  { text: '我们', py: 'women' },
  { text: '你们', py: 'nimen' },
  { text: '他们', py: 'tamen' },
  { text: '知道', py: 'zhidao' },
  { text: '需要', py: 'xuyao' },
  { text: '怎么', py: 'zenme' },
  { text: '因为', py: 'yinwei' },
  { text: '所以', py: 'suoyi' },
  { text: '但是', py: 'danshi' },
  { text: '如果', py: 'ruguo' },
  { text: '时间', py: 'shijian' },
  { text: '开始', py: 'kaishi' },
  { text: '完成', py: 'wancheng' },
  // 高频食材与餐食
  { text: '鲱鱼', py: 'feiyu' },
  { text: '烟熏鲱鱼', py: 'yanxunfeiyu' },
  { text: '鲱鱼罐头', py: 'feiyuguantou' },
  { text: '肥鱼', py: 'feiyu' },
  { text: '西兰花', py: 'xilanhua' },
  { text: '西蓝花', py: 'xilanhua' },
  { text: '可乐', py: 'kele' },
  { text: '可口可乐', py: 'kekoukele' },
  { text: '百事可乐', py: 'baishikele' },
  { text: '雪碧', py: 'xuebi' },
  { text: '芬达', py: 'fenda' },
  { text: '薯片', py: 'shupian' },
  { text: '乐事薯片', py: 'leshishupian' },
  { text: '鸡蛋', py: 'jidan' },
  { text: '水煮蛋', py: 'shuizhudan' },
  { text: '荷包蛋', py: 'hebaodan' },
  { text: '牛奶', py: 'niunai' },
  { text: '纯牛奶', py: 'chunniunai' },
  { text: '酸奶', py: 'suannai' },
  { text: '豆浆', py: 'doujiang' },
  { text: '米饭', py: 'mifan' },
  { text: '白米饭', py: 'baimifan' },
  { text: '糙米饭', py: 'caomifan' },
  { text: '杂粮饭', py: 'zaliangfan' },
  { text: '燕麦', py: 'yanmai' },
  { text: '全麦面包', py: 'quanmaimianbao' },
  { text: '吐司', py: 'tusi' },
  { text: '馒头', py: 'mantou' },
  { text: '包子', py: 'baozi' },
  { text: '水饺', py: 'shuijiao' },
  { text: '饺子', py: 'jiaozi' },
  { text: '馄饨', py: 'huntun' },
  { text: '面条', py: 'miantiao' },
  { text: '拉面', py: 'lamian' },
  { text: '牛肉面', py: 'niuroumian' },
  { text: '螺蛳粉', py: 'luosifen' },
  { text: '米线', py: 'mixian' },
  { text: '鸡胸肉', py: 'jixiongrou' },
  { text: '鸡腿', py: 'jitui' },
  { text: '牛肉', py: 'niurou' },
  { text: '牛排', py: 'niupai' },
  { text: '猪肉', py: 'zhurou' },
  { text: '排骨', py: 'paigu' },
  { text: '羊肉', py: 'yangrou' },
  { text: '三文鱼', py: 'sanwenyu' },
  { text: '鲈鱼', py: 'luyu' },
  { text: '鳕鱼', py: 'xueyu' },
  { text: '带鱼', py: 'daiyu' },
  { text: '鳗鱼', py: 'manyu' },
  { text: '秋刀鱼', py: 'qiudaoyu' },
  { text: '金枪鱼', py: 'jinqiangyu' },
  { text: '大虾', py: 'daxia' },
  { text: '基围虾', py: 'jiweixia' },
  { text: '生蚝', py: 'shenghao' },
  { text: '螃蟹', py: 'pangxie' },
  { text: '豆腐', py: 'doufu' },
  { text: '菠菜', py: 'bocai' },
  { text: '生菜', py: 'shengcai' },
  { text: '白菜', py: 'baicai' },
  { text: '黄瓜', py: 'huanggua' },
  { text: '西红柿', py: 'xihongshi' },
  { text: '番茄', py: 'fanqie' },
  { text: '番茄炒蛋', py: 'fanqiechaodan' },
  { text: '土豆', py: 'tudou' },
  { text: '红薯', py: 'hongshu' },
  { text: '紫薯', py: 'zishu' },
  { text: '山药', py: 'shanyao' },
  { text: '玉米', py: 'yumi' },
  { text: '南瓜', py: 'nangua' },
  { text: '苹果', py: 'pingguo' },
  { text: '香蕉', py: 'xiangjiao' },
  { text: '橙子', py: 'chengzi' },
  { text: '草莓', py: 'caomei' },
  { text: '蓝莓', py: 'lanmei' },
  { text: '西瓜', py: 'xigua' },
  { text: '葡萄', py: 'putao' },
  { text: '牛油果', py: 'niuyouguo' },
  { text: '榴莲', py: 'liulian' },
  { text: '咖啡', py: 'kafei' },
  { text: '美式咖啡', py: 'meishikafei' },
  { text: '拿铁', py: 'natie' },
  { text: '奶茶', py: 'naicha' },
  { text: '柠檬茶', py: 'ningmengcha' },
  { text: '巧克力', py: 'qiaokeli' },
  { text: '饼干', py: 'binggan' },
  { text: '蛋糕', py: 'dangao' },
  { text: '坚果', py: 'jianguo' },
  { text: '核桃', py: 'hetao' },
  { text: '巴旦木', py: 'badanmu' },
  { text: '汉堡', py: 'hanbao' },
  { text: '披萨', py: 'pisa' },
  { text: '寿司', py: 'shousi' },
  { text: '沙拉', py: 'shala' },
  { text: '火锅', py: 'huoguo' },
  { text: '烧烤', py: 'shaokao' },
  { text: '炸鸡', py: 'zhaji' },
  { text: '泡面', py: 'paomian' },
  { text: '方便面', py: 'fangbianmian' },
  { text: '辣条', py: 'latiao' },
  { text: '牛肉干', py: 'niurougan' },
  { text: '汤圆', py: 'tangyuan' },
  { text: '粽子', py: 'zongzi' },
  { text: '排骨汤', py: 'paigutang' },
  { text: '鸡汤', py: 'jitang' },
  { text: '紫菜蛋花汤', py: 'zicaidanhuatang' },
];

// 反向单字 -> 拼音映射表（用于给任意食品库名称自动建立拼音与首字母索引）
const CHAR_TO_PY = new Map<string, string>();
for (const [py, chars] of Object.entries(PINYIN_CHAR_MAP)) {
  for (const ch of chars) {
    if (!CHAR_TO_PY.has(ch)) {
      CHAR_TO_PY.set(ch, py);
    }
  }
}

export interface PhraseEntry {
  text: string;
  fullPy: string;
  initials: string;
  syllables: string[];
  syllablesT9: string[];
  fullT9: string;
  initT9: string;
}

const LETTER_TO_T9: Record<string, string> = {
  a: '2', b: '2', c: '2',
  d: '3', e: '3', f: '3',
  g: '4', h: '4', i: '4',
  j: '5', k: '5', l: '5',
  m: '6', n: '6', o: '6',
  p: '7', q: '7', r: '7', s: '7',
  t: '8', u: '8', v: '8',
  w: '9', x: '9', y: '9', z: '9',
};

function pyToT9Digits(py: string): string {
  let digits = '';
  for (let i = 0; i < py.length; i++) {
    const d = LETTER_TO_T9[py[i]];
    if (d) digits += d;
  }
  return digits;
}

const PINYIN_ENTRIES: Array<[string, string]> = Object.entries(PINYIN_CHAR_MAP);

const SYLLABLE_T9_LIST: Array<{ syl: string; t9: string }> = PINYIN_ENTRIES.map(([syl]) => ({
  syl,
  t9: pyToT9Digits(syl),
}));

const EXACT_T9_SYLLABLE_MAP = new Map<string, string[]>();
for (const item of SYLLABLE_T9_LIST) {
  const arr = EXACT_T9_SYLLABLE_MAP.get(item.t9);
  if (arr) arr.push(item.syl);
  else EXACT_T9_SYLLABLE_MAP.set(item.t9, [item.syl]);
}

/**
 * 归一化常见中文模糊音（平翘舌 z/zh c/ch s/sh、前后鼻音 in/ing en/eng an/ang、l/n）
 */
export function normalizeFuzzyPinyin(py: string): string {
  return py
    .toLowerCase()
    .replace(/zh/g, 'z')
    .replace(/ch/g, 'c')
    .replace(/sh/g, 's')
    .replace(/ing\b/g, 'in')
    .replace(/eng\b/g, 'en')
    .replace(/ang\b/g, 'an');
}

export function toPinyinInfo(text: string): {
  fullPy: string;
  initials: string;
  syllables: string[];
} {
  let fullPy = '';
  let initials = '';
  const syllables: string[] = [];
  for (const ch of text) {
    const py = CHAR_TO_PY.get(ch);
    if (py) {
      fullPy += py;
      initials += py[0];
      syllables.push(py);
    } else if (/[a-zA-Z0-9]/.test(ch)) {
      const lower = ch.toLowerCase();
      fullPy += lower;
      initials += lower;
      syllables.push(lower);
    }
  }
  return { fullPy, initials, syllables };
}

/**
 * 贪婪切分拼音串为合法音节序列（如 "nihao" -> ["ni", "hao"]，"feiyu" -> ["fei", "yu"]）
 */
function segmentPinyin(input: string): string[] {
  const out: string[] = [];
  let idx = 0;
  while (idx < input.length) {
    let matched = '';
    const maxLen = Math.min(6, input.length - idx);
    for (let len = maxLen; len >= 1; len--) {
      const sub = input.slice(idx, idx + len);
      if (PINYIN_CHAR_MAP[sub]) {
        // 避免前段吃掉后段声母导致剩余串完全无解（如 "nihao" 切出 "ni" + "hao"）
        const rem = input.slice(idx + len);
        if (
          rem.length === 0 ||
          PINYIN_CHAR_MAP[rem] ||
          rem.length >= 2 ||
          INITIAL_TOP_CHARS[rem[0]]
        ) {
          matched = sub;
          break;
        }
      }
    }
    if (matched) {
      out.push(matched);
      idx += matched.length;
    } else {
      // 单字母简拼段（如 fyu 中的 f）
      out.push(input[idx]);
      idx += 1;
    }
  }
  return out;
}

/**
 * 简拼 + 全拼混输匹配：如 "fyu" 精准匹配 ["fei", "yu"]（f 匹配 fei，yu 匹配 yu -> 鲱鱼），
 * "nihao" 匹配 ["ni", "hao"]（你好）与 ["nin", "hao"]（您好）！
 */
function matchHybridSyllables(input: string, syllables: string[]): number {
  const n = syllables.length;
  if (n === 0 || input.length === 0) return 0;

  // 若输入长度小于音节数，无法逐音节对齐（交给 initials.startsWith 处理）
  const memo = new Map<number, number>();

  const dfs = (pos: number, sylIdx: number): number => {
    if (pos === input.length) {
      // 输入耗尽：若刚好对齐全部音节给最高分；否则按已覆盖比例打分
      if (sylIdx === n) return 100;
      if (sylIdx >= 2) return 72;
      return 0;
    }
    if (sylIdx >= n) return 0;

    const key = (pos << 5) | sylIdx;
    const cached = memo.get(key);
    if (cached !== undefined) return cached;

    const syl = syllables[sylIdx];
    const fuzzSyl = normalizeFuzzyPinyin(syl);
    let best = 0;

    // 1. 尝试当前音节精确匹配或前缀匹配（包括单字母声母简拼如 'f' 匹配 'fei'）
    const maxTake = Math.min(syl.length + 1, input.length - pos);
    for (let len = 1; len <= maxTake; len++) {
      const seg = input.slice(pos, pos + len);
      let segScore = 0;
      if (syl === seg) {
        segScore = 100;
      } else if (syl.startsWith(seg)) {
        segScore = len === 1 ? 82 : 90;
      } else if (len >= 2 && fuzzSyl === normalizeFuzzyPinyin(seg)) {
        segScore = 88;
      } else if (len >= 2 && fuzzSyl.startsWith(normalizeFuzzyPinyin(seg))) {
        segScore = 80;
      }

      if (segScore > 0) {
        const rest = dfs(pos + len, sylIdx + 1);
        if (rest > 0) {
          const combined = Math.round((segScore + rest) / 2);
          if (combined > best) best = combined;
        }
      }
    }

    memo.set(key, best);
    return best;
  };

  return dfs(0, 0);
}

/**
 * T9 9 键混输匹配（如 398 -> 3(f) + 98(yu) -> 鲱鱼）
 */
function matchHybridT9(digits: string, syllablesT9: string[]): number {
  const n = syllablesT9.length;
  if (n === 0 || digits.length === 0) return 0;
  const memo = new Map<number, number>();

  const dfs = (pos: number, sylIdx: number): number => {
    if (pos === digits.length) {
      return sylIdx === n ? 100 : sylIdx >= 2 ? 70 : 0;
    }
    if (sylIdx >= n) return 0;

    const key = (pos << 5) | sylIdx;
    const cached = memo.get(key);
    if (cached !== undefined) return cached;

    const syl = syllablesT9[sylIdx];
    let best = 0;
    const maxTake = Math.min(syl.length, digits.length - pos);
    for (let len = 1; len <= maxTake; len++) {
      const seg = digits.slice(pos, pos + len);
      if (syl.startsWith(seg)) {
        const segScore = syl === seg ? 100 : len === 1 ? 80 : 88;
        const rest = dfs(pos + len, sylIdx + 1);
        if (rest > 0) {
          const combined = Math.round((segScore + rest) / 2);
          if (combined > best) best = combined;
        }
      }
    }
    memo.set(key, best);
    return best;
  };

  return dfs(0, 0);
}

const BASE_PHRASE_INDEX: PhraseEntry[] = (() => {
  const seen = new Set<string>();
  const list: PhraseEntry[] = [];
  for (const p of EXTRA_FOOD_PHRASES) {
    if (seen.has(p.text)) continue;
    seen.add(p.text);
    const info = toPinyinInfo(p.text);
    const fullPy = p.py || info.fullPy;
    const syllables = info.syllables.length > 0 ? info.syllables : segmentPinyin(fullPy);
    list.push({
      text: p.text,
      fullPy,
      initials: info.initials || syllables.map((s) => s[0] ?? '').join(''),
      syllables,
      syllablesT9: syllables.map(pyToT9Digits),
      fullT9: pyToT9Digits(fullPy),
      initT9: pyToT9Digits(info.initials || syllables.map((s) => s[0] ?? '').join('')),
    });
  }
  return list;
})();

const FOOD_INDEX_CACHE = new WeakMap<FoodItem[], PhraseEntry[]>();

interface IndexedPhraseItem {
  entry: PhraseEntry;
  origIndex: number;
}
const PHRASE_FIRST_CHAR_BUCKETS = new WeakMap<
  PhraseEntry[],
  Map<string, IndexedPhraseItem[]>
>();

function getPhraseBucketByFirstChar(
  phraseIndex: PhraseEntry[],
  firstChar: string
): IndexedPhraseItem[] {
  let map = PHRASE_FIRST_CHAR_BUCKETS.get(phraseIndex);
  if (!map) {
    map = new Map<string, IndexedPhraseItem[]>();
    for (let i = 0; i < phraseIndex.length; i++) {
      const entry = phraseIndex[i];
      const ch = entry.fullPy[0];
      if (!ch) continue;
      let list = map.get(ch);
      if (!list) {
        list = [];
        map.set(ch, list);
      }
      list.push({ entry, origIndex: i });
    }
    PHRASE_FIRST_CHAR_BUCKETS.set(phraseIndex, map);
  }
  return map.get(firstChar) ?? [];
}

/**
 * 结合内置常用词库 + 应用当前食品库动态构建完整拼音检索索引（WeakMap 缓存，零重复构索引）
 */
export function buildFoodPinyinIndex(foods?: FoodItem[]): PhraseEntry[] {
  if (!foods || foods.length === 0) return BASE_PHRASE_INDEX;
  const cached = FOOD_INDEX_CACHE.get(foods);
  if (cached) return cached;

  const seen = new Set<string>(BASE_PHRASE_INDEX.map((e) => e.text));
  const list: PhraseEntry[] = [...BASE_PHRASE_INDEX];

  for (const f of foods) {
    const base = f.name.split('（')[0].trim();
    for (const cand of [base, f.name]) {
      if (!cand || cand.length > 10 || seen.has(cand)) continue;
      const info = toPinyinInfo(cand);
      if (!info.fullPy) continue;
      seen.add(cand);
      list.push({
        text: cand,
        fullPy: info.fullPy,
        initials: info.initials,
        syllables: info.syllables,
        syllablesT9: info.syllables.map(pyToT9Digits),
        fullT9: pyToT9Digits(info.fullPy),
        initT9: pyToT9Digits(info.initials),
      });
    }
  }

  FOOD_INDEX_CACHE.set(foods, list);
  return list;
}

function getCharPoolForSyllable(syl: string): string {
  const loaded = getLoadedPinyinDict();
  if (loaded?.chars[syl]) return loaded.chars[syl];
  return PINYIN_CHAR_MAP[syl] ?? '';
}

function isValidSyllable(syl: string): boolean {
  const loaded = getLoadedPinyinDict();
  if (loaded) return loaded.validSyllables.has(syl);
  return Boolean(PINYIN_CHAR_MAP[syl]);
}

function segmentPinyinWithOffsets(rawPy: string): {
  segs: string[];
  endOffsets: number[];
  clean: string;
} {
  const lower = rawPy.toLowerCase();
  const segs: string[] = [];
  const endOffsets: number[] = [];
  let clean = '';

  let idx = 0;
  while (idx < lower.length) {
    const ch = lower[idx];
    if (ch === "'") {
      idx++;
      continue;
    }
    if (ch < 'a' || ch > 'z') {
      idx++;
      continue;
    }

    // 找到当前分节终点（遇到分词符 ' 或非字母即断开）
    let blockEnd = idx;
    while (blockEnd < lower.length && lower[blockEnd] >= 'a' && lower[blockEnd] <= 'z') {
      blockEnd++;
    }

    let pos = idx;
    while (pos < blockEnd) {
      let matched = '';
      const maxLen = Math.min(6, blockEnd - pos);
      for (let len = maxLen; len >= 1; len--) {
        const sub = lower.slice(pos, pos + len);
        if (isValidSyllable(sub)) {
          // 避免把后续有效音节的声母吞掉（如 xian -> xian，而 jinan -> ji + nan 优于 jin + an）
          if (len >= 2 && pos + len < blockEnd) {
            const remFirst = lower[pos + len];
            const remRest = lower.slice(pos + len);
            const hasRemSyl =
              isValidSyllable(remRest.slice(0, Math.min(6, remRest.length))) ||
              isValidSyllable(remRest.slice(0, Math.min(4, remRest.length))) ||
              isValidSyllable(remRest.slice(0, Math.min(3, remRest.length))) ||
              isValidSyllable(remRest.slice(0, Math.min(2, remRest.length))) ||
              isValidSyllable(remFirst);
            if (!hasRemSyl && len > 1) {
              const shorter = lower.slice(pos, pos + len - 1);
              const altRem = lower.slice(pos + len - 1);
              const altStartsValid =
                isValidSyllable(altRem.slice(0, Math.min(4, altRem.length))) ||
                isValidSyllable(altRem.slice(0, Math.min(3, altRem.length))) ||
                isValidSyllable(altRem.slice(0, Math.min(2, altRem.length)));
              if (isValidSyllable(shorter) && altStartsValid) {
                matched = shorter;
                break;
              }
            }
          }
          matched = sub;
          break;
        }
      }
      if (!matched) {
        matched = lower[pos];
      }
      segs.push(matched);
      clean += matched;
      pos += matched.length;
      // 若紧跟分词符 '，一并纳入已消费长度
      const consumedEnd = pos < lower.length && lower[pos] === "'" ? pos + 1 : pos;
      endOffsets.push(consumedEnd);
    }

    idx = blockEnd;
  }

  return { segs, endOffsets, clean };
}

/**
 * 高频口语/日常短语补充表（弥补新闻语料词典对口语词组如“你在、腻在、干啥、边个、吃啥、怎么了”的覆盖缺口）
 * 注意：绝不在此处放入“𰻝𰻝面”，该词仅在输入精确完整拼音 "biangbiangmian" 时单独触发。
 */
const COLLOQUIAL_PHRASE_DEFS: Array<[string, string[]]> = [
  ['nizai', ['你在', '腻在', '拟在']],
  ['wozai', ['我在']],
  ['tazai', ['他在', '她在']],
  ['zainar', ['在哪儿']],
  ['zaina', ['在哪']],
  ['zainali', ['在哪里']],
  ['gansha', ['干啥']],
  ['ganma', ['干嘛', '干吗']],
  ['ganshenme', ['干什么']],
  ['zuoshenme', ['做什么']],
  ['nizaigan', ['你在干']],
  ['nizaigansha', ['你在干啥']],
  ['nizaiganma', ['你在干嘛']],
  ['nizaiganshenme', ['你在干什么']],
  ['wozaichi', ['我在吃']],
  ['nizaichi', ['你在吃']],
  ['chishenme', ['吃什么']],
  ['chisha', ['吃啥']],
  ['heshenme', ['喝什么']],
  ['hesha', ['喝啥']],
  ['maishenme', ['买什么']],
  ['kanshenme', ['看什么']],
  ['shuoshenme', ['说什么']],
  ['xiangshenme', ['想什么']],
  ['wanshangchi', ['晚上吃']],
  ['zhongwuchi', ['中午吃']],
  ['zaoshangchi', ['早上吃']],
  ['jintianchi', ['今天吃']],
  ['mingtianchi', ['明天吃']],
  ['biange', ['变革', '边个']],
  ['biangeng', ['变更']],
  ['bianguan', ['边关']],
  ['biancheng', ['变成']],
  ['biande', ['变得']],
  ['bianhua', ['变化']],
  ['shenme', ['什么']],
  ['shenmeshihou', ['什么时候']],
  ['shashihou', ['啥时候']],
  ['zenme', ['怎么']],
  ['zenmele', ['怎么了']],
  ['zenmeban', ['怎么办']],
  ['zenmeyang', ['怎么样']],
  ['weishenme', ['为什么']],
  ['duibuqi', ['对不起']],
  ['buhaoyisi', ['不好意思']],
  ['meiguanxi', ['没关系']],
  ['meishi', ['没事']],
  ['xiexie', ['谢谢']],
  ['xiexieni', ['谢谢你']],
  ['bukeqi', ['不客气']],
  ['nihao', ['你好']],
  ['ninhao', ['您好']],
  ['haode', ['好的']],
  ['haoba', ['好吧']],
  ['xingba', ['行吧']],
  ['keyi', ['可以']],
  ['buxing', ['不行']],
  ['buzhidao', ['不知道']],
  ['zhendema', ['真的吗']],
  ['shibushi', ['是不是']],
  ['youmeiyou', ['有没有']],
  ['haobuhao', ['好不好']],
  ['duibudui', ['对不对']],
  ['xingbuxing', ['行不行']],
  ['nengbuneng', ['能不能']],
  ['yaobuyao', ['要不要']],
  ['qunali', ['去哪里']],
  ['qunar', ['去哪儿']],
  ['quna', ['去哪']],
  ['chifan', ['吃饭']],
  ['shuijiao', ['睡觉']],
  ['huijia', ['回家']],
  ['xiaban', ['下班']],
  ['shangban', ['上班']],
  ['qichuang', ['起床']],
  ['jiayou', ['加油']],
  ['zaoan', ['早安']],
  ['wanan', ['晚安']],
  ['baibai', ['拜拜']],
  ['haha', ['哈哈']],
  ['hahaha', ['哈哈哈']],
  ['taibangle', ['太棒了']],
  ['zhenhaochi', ['真好吃']],
  ['buhaochi', ['不好吃']],
  ['feiyu', ['鲱鱼', '肥鱼']],
  ['xilanhua', ['西兰花', '西蓝花']],
  ['malatang', ['麻辣烫']],
  ['malaxiangguo', ['麻辣香锅']],
  ['xihongshi', ['西红柿']],
  ['xihongshichaodan', ['西红柿炒蛋']],
];

function pushUniqueSmall(map: Map<string, string[]>, key: string, words: string[], cap = 16) {
  let arr = map.get(key);
  if (!arr) {
    arr = [];
    map.set(key, arr);
  }
  for (let i = 0; i < words.length && arr.length < cap; i++) {
    if (!arr.includes(words[i])) arr.push(words[i]);
  }
}

const COLLOQUIAL_EXACT = new Map<string, string[]>();
const COLLOQUIAL_HYBRID = new Map<string, string[]>();
const COLLOQUIAL_INITIALS = new Map<string, string[]>();
const COLLOQUIAL_PREFIX2 = new Map<string, Array<[string, string[]]>>();

for (const [pyKey, words] of COLLOQUIAL_PHRASE_DEFS) {
  pushUniqueSmall(COLLOQUIAL_EXACT, pyKey, words, 12);

  if (pyKey.length >= 3) {
    const p2 = pyKey.slice(0, 2);
    let bucket = COLLOQUIAL_PREFIX2.get(p2);
    if (!bucket) {
      bucket = [];
      COLLOQUIAL_PREFIX2.set(p2, bucket);
    }
    bucket.push([pyKey, words]);
  }

  const syls = segmentPinyin(pyKey);
  const inits = syls.map((s) => s[0] ?? '').join('');
  if (inits.length >= 2 && inits.length <= 5) {
    pushUniqueSmall(COLLOQUIAL_INITIALS, inits, words, 16);
  }
  if (syls.length === 2) {
    const [s0, s1] = syls;
    if (s0.length >= 2 && s1.length >= 1) {
      pushUniqueSmall(COLLOQUIAL_HYBRID, s0 + s1[0], words, 16);
    }
    if (s0.length >= 1 && s1.length >= 2) {
      pushUniqueSmall(COLLOQUIAL_HYBRID, s0[0] + s1, words, 12);
    }
  } else if (syls.length === 3) {
    const [s0, s1, s2] = syls;
    pushUniqueSmall(COLLOQUIAL_HYBRID, s0 + s1[0] + s2[0], words, 16);
    pushUniqueSmall(COLLOQUIAL_HYBRID, s0 + s1 + s2[0], words, 14);
    pushUniqueSmall(COLLOQUIAL_HYBRID, s0[0] + s1[0] + s2, words, 10);
  } else if (syls.length === 4) {
    const [s0, s1, s2, s3] = syls;
    pushUniqueSmall(COLLOQUIAL_HYBRID, s0 + s1 + s2 + s3[0], words, 12);
    pushUniqueSmall(COLLOQUIAL_HYBRID, s0 + s1 + s2[0] + s3[0], words, 12);
  }
}

interface BeamNode {
  text: string;
  score: number;
  lastChunk: string;
  lastSpanPy: string;
}

/**
 * 通用混合全拼 + 简拼 + 尾段未说完补全 Beam Search 解码器：
 * - 支持任意长度（最多 20 音节段）的全拼/简拼混输（如 nizaigansm、biangbiangmian、wanshangchish）；
 * - 同时产出 dp[2..N] 各个前缀位置的自然候选，确保逐段预选（如 腻在 -> gansm，你在干啥 -> m，变革 -> biangmian）丝滑切换。
 */
function decodeMixedPinyinBeam(
  segs: string[],
  loaded: ReturnType<typeof getLoadedPinyinDict>
): BeamNode[][] {
  const N = Math.min(segs.length, 20);
  const BEAM_WIDTH = 16;
  const dp: BeamNode[][] = Array.from({ length: N + 1 }, () => []);
  dp[0] = [{ text: '', score: 0, lastChunk: '', lastSpanPy: '' }];

  const getTrailingPrefixHits = (
    prefixPy: string
  ): Array<{ word: string; extraLen: number; colloquial: boolean }> => {
    const out: Array<{ word: string; extraLen: number; colloquial: boolean }> = [];
    const seen = new Set<string>();
    const p2 = prefixPy.slice(0, 2);

    const collBucket = COLLOQUIAL_PREFIX2.get(p2);
    if (collBucket) {
      for (let i = 0; i < collBucket.length; i++) {
        const [k, ws] = collBucket[i];
        if (k.length > prefixPy.length && k.startsWith(prefixPy)) {
          const extra = k.length - prefixPy.length;
          for (let wi = 0; wi < Math.min(2, ws.length); wi++) {
            if (!seen.has(ws[wi])) {
              seen.add(ws[wi]);
              out.push({ word: ws[wi], extraLen: extra, colloquial: true });
            }
          }
        }
      }
    }

    const dictBucket = loaded?.prefix2Index.get(p2);
    if (dictBucket) {
      for (let i = 0; i < dictBucket.length && out.length < 10; i++) {
        const [k, wsStr] = dictBucket[i];
        if (k.length > prefixPy.length && k.length <= prefixPy.length + 5 && k.startsWith(prefixPy)) {
          const extra = k.length - prefixPy.length;
          const ws = wsStr.split(' ');
          for (let wi = 0; wi < Math.min(2, ws.length) && out.length < 10; wi++) {
            if (!seen.has(ws[wi])) {
              seen.add(ws[wi]);
              out.push({ word: ws[wi], extraLen: extra, colloquial: false });
            }
          }
        }
      }
    }

    return out
      .sort((a, b) => Number(b.colloquial) - Number(a.colloquial) || a.extraLen - b.extraLen)
      .slice(0, 5);
  };

  for (let i = 0; i < N; i++) {
    const srcBeams = dp[i];
    if (srcBeams.length === 0) continue;

    const maxJ = Math.min(N, i + 5);
    for (let j = i + 1; j <= maxJ; j++) {
      const span = j - i;
      const subSegs = segs.slice(i, j);
      const subPy = subSegs.join('');
      const edges: Array<{ text: string; score: number }> = [];
      const edgeSeen = new Set<string>();

      const pushEdge = (word: string, sc: number) => {
        if (!word || edgeSeen.has(word)) return;
        edgeSeen.add(word);
        edges.push({ text: word, score: sc });
      };

      if (span >= 2) {
        // 1. 精确全拼词组（口语库 + 48,000 现代词典）
        const cExact = COLLOQUIAL_EXACT.get(subPy);
        if (cExact) {
          for (let wi = 0; wi < Math.min(4, cExact.length); wi++) {
            pushEdge(cExact[wi], 430 * span - wi * 16);
          }
        }
        const dExact = loaded?.phrases[subPy];
        if (dExact) {
          const ws = dExact.split(' ');
          for (let wi = 0; wi < Math.min(4, ws.length); wi++) {
            pushEdge(ws[wi], 400 * span - wi * 16);
          }
        }

        // 2. 全拼 + 简拼混输词组（如 biang -> 变革/变更/边个，gans -> 干啥/感受，gansm -> 干什么）
        const cHyb = COLLOQUIAL_HYBRID.get(subPy);
        if (cHyb) {
          for (let wi = 0; wi < Math.min(4, cHyb.length); wi++) {
            pushEdge(cHyb[wi], 390 * span - wi * 14);
          }
        }
        const dHyb = loaded?.hybridIndex.get(subPy);
        if (dHyb) {
          for (let wi = 0; wi < Math.min(4, dHyb.length); wi++) {
            pushEdge(dHyb[wi], 360 * span - wi * 14);
          }
        }

        // 3. 纯简拼首字母词组（如 sm -> 什么，gs -> 干啥/告诉，bg -> 变革/变更/边个）
        if (subSegs.every((s) => s.length === 1)) {
          const cInit = COLLOQUIAL_INITIALS.get(subPy);
          if (cInit) {
            for (let wi = 0; wi < Math.min(4, cInit.length); wi++) {
              pushEdge(cInit[wi], 355 * span - wi * 14);
            }
          }
          const dInit = loaded?.initialsIndex.get(subPy);
          if (dInit) {
            for (let wi = 0; wi < Math.min(4, dInit.length); wi++) {
              pushEdge(dInit[wi], 320 * span - wi * 14);
            }
          }
        }

        // 4. 尾段未说完前缀补全（如 nizaiganshe 的 ganshe -> 干什么；wanshangchish 的 chish -> 吃什么）
        if (j === N && subPy.length >= 3) {
          const prefHits = getTrailingPrefixHits(subPy);
          for (let pi = 0; pi < prefHits.length; pi++) {
            const ph = prefHits[pi];
            const collBonus = ph.colloquial ? 110 : 0;
            pushEdge(ph.word, 315 * span + collBonus - ph.extraLen * 10 - pi * 14);
          }
        }
      } else {
        // span === 1：完整音节或单字母声母（注意单字母 m/n 在拼音输入中 99% 是声母“吗/没/你/那”，仅 a/o/e 视作独立单字母音节）
        const seg = segs[i];
        const treatAsFullSyl =
          isValidSyllable(seg) && (seg.length >= 2 || seg === 'a' || seg === 'o' || seg === 'e');
        if (treatAsFullSyl) {
          const pool = getCharPoolForSyllable(seg);
          const cap = Math.min(4, pool.length);
          const rankScores = [195, 130, 102, 82];
          for (let ci = 0; ci < cap; ci++) {
            pushEdge(pool[ci], rankScores[ci] ?? 70);
          }
        } else {
          const initPool = INITIAL_TOP_CHARS[seg] ?? '';
          const cap = Math.min(4, initPool.length);
          const rankScores = [135, 102, 84, 70];
          for (let ci = 0; ci < cap; ci++) {
            pushEdge(initPool[ci], rankScores[ci] ?? 60);
          }
        }
      }

      if (edges.length === 0) continue;

      const dest = dp[j];
      for (let bi = 0; bi < srcBeams.length; bi++) {
        const b = srcBeams[bi];
        for (let ei = 0; ei < edges.length; ei++) {
          const e = edges[ei];
          // 相邻同音重叠加分（例如 biang + biang -> 边个边个 / 变更变更 / 变革变革 优先于混搭组合）
          const symmetryBonus =
            b.lastSpanPy === subPy && b.lastChunk === e.text && e.text.length >= 2 ? 56 : 0;
          dest.push({
            text: b.text + e.text,
            score: b.score + e.score + symmetryBonus,
            lastChunk: e.text,
            lastSpanPy: subPy,
          });
        }
      }
    }

    // 剪枝去重保留下一位置 Top-K
    if (i + 1 <= N && dp[i + 1].length > 0) {
      const bestByText = new Map<string, BeamNode>();
      for (const node of dp[i + 1]) {
        const prev = bestByText.get(node.text);
        if (!prev || node.score > prev.score) {
          bestByText.set(node.text, node);
        }
      }
      dp[i + 1] = Array.from(bestByText.values())
        .sort((a, b) => b.score - a.score)
        .slice(0, BEAM_WIDTH);
    }
  }

  return dp;
}

/**
 * 预测用户“还没说完”的常见口语延续词/句尾语气词
 * 例：你在干什么 -> 你在干什么呢 / 你在干什么呀 / 你在干什么啊；对不起 -> 对不起啊 / 对不起啦；晚上吃 -> 晚上吃什么
 */
function generateSentenceContinuations(baseText: string): string[] {
  if (!baseText || baseText.length < 2 || baseText.length > 10) return [];
  const out: string[] = [];

  if (/(什么|干啥|干嘛|哪儿|哪里|在哪|怎么了|怎么办|为什么|啥时候|什么时候|多少|几点)$/.test(baseText)) {
    out.push(`${baseText}呢`, `${baseText}呀`, `${baseText}啊`);
  } else if (/(你好|您好)$/.test(baseText)) {
    out.push(`${baseText}呀`, `${baseText}啊`, `${baseText}吗`);
  } else if (/(对不起|不好意思|谢谢|谢谢你|没关系|早安|晚安|加油|好的)$/.test(baseText)) {
    out.push(`${baseText}啊`, `${baseText}呀`, `${baseText}啦`);
  } else if (/(吃饭|睡觉|回家|下班|起床|运动|跑步)$/.test(baseText)) {
    out.push(`${baseText}了吗`, `${baseText}没`, `${baseText}呢`);
  } else if (/(晚上吃|中午吃|早上吃|今天吃|明天吃|你在吃|我在吃|想吃|要吃)$/.test(baseText)) {
    out.push(`${baseText}什么`, `${baseText}啥`, `${baseText}了吗`);
  }

  return out;
}

/**
 * 拼音全键富候选查询（接入完整最新版新华字典 20,856 字 + 48,000 现代汉语高频词库 + 混合全拼/简拼 Beam 解码器）：
 * - 返回每条候选及其 consumedLen，支持多段与逐字预选组合（如 nizaigansm 选“腻在”->“腻在gansm”，选“你在干啥”->“你在干啥m”；biangbiangmian 选“变革”->“变革biangmian”）；
 * - 支持全拼（duibuqi -> 对不起）、简拼（dbq -> 对不起）、混输（fyu -> 鲱鱼、nizaigansm -> 你在干什么）、未说完句尾/词尾联想；
 * - 严格约束：仅输入精确拼音 "biangbiangmian" 时才预测“𰻝𰻝面”；
 * - 最多返回 100 个候选词，按现代词频 + 语境结构 + 用户习惯词频综合排序。
 */
export function queryPinyinCandidatesRich(
  rawPy: string,
  phraseIndex: PhraseEntry[],
  limit = 100
): ImeCandidateItem[] {
  const { segs, endOffsets, clean: q } = segmentPinyinWithOffsets(rawPy);
  if (!q) return [];

  const fullConsumed = rawPy.length;
  const loaded = getLoadedPinyinDict();
  const scored = new Map<string, { score: number; consumedLen: number }>();

  const addScore = (text: string, baseScore: number, consumedLen: number) => {
    if (!text) return;
    const boost = Math.min(360, getImeCandidateBoost(text));
    const total = baseScore + boost;
    const prev = scored.get(text);
    if (!prev || total > prev.score) {
      scored.set(text, { score: total, consumedLen });
    }
  };

  // 1. 单字母输入（例如 "n" -> 牛、奶、你、尼、能… + 新华字典 n 开头音节单字，最多 100 项）
  if (q.length === 1) {
    const topChars = INITIAL_TOP_CHARS[q] ?? '';
    for (let i = 0; i < topChars.length; i++) {
      addScore(topChars[i], 1100 - i * 6, fullConsumed);
    }
    const exactSingle = getCharPoolForSyllable(q);
    for (let i = 0; i < Math.min(40, exactSingle.length); i++) {
      addScore(exactSingle[i], 1020 - i * 6, fullConsumed);
    }
    const charMap = loaded?.chars ?? PINYIN_CHAR_MAP;
    for (const [py, chars] of Object.entries(charMap)) {
      if (py.startsWith(q) && py !== q) {
        for (let j = 0; j < Math.min(6, chars.length); j++) {
          addScore(chars[j], 820 - j * 12, fullConsumed);
        }
      }
    }
    const bucket = getPhraseBucketByFirstChar(phraseIndex, q);
    for (let bi = 0; bi < bucket.length; bi++) {
      const { entry, origIndex } = bucket[bi];
      if (entry.initials.startsWith(q) && entry.text.length <= 3) {
        addScore(entry.text, 720 - entry.text.length * 10 - origIndex * 0.05, fullConsumed);
      }
    }
  } else {
    // 专有精确触发规则：仅当输入严格等于 "biangbiangmian" 时预测“𰻝𰻝面”
    if (q === 'biangbiangmian') {
      addScore('\u{30EDD}\u{30EDD}面', 1760, fullConsumed);
    }

    // 2. 口语高频词库 & 48,000 现代汉语词典全拼精确匹配（如 duibuqi -> 对不起，mala -> 麻辣）
    const collFull = COLLOQUIAL_EXACT.get(q);
    if (collFull) {
      for (let i = 0; i < collFull.length; i++) {
        addScore(collFull[i], 1560 - i * 16, fullConsumed);
      }
    }
    const dictFull = loaded?.phrases[q];
    if (dictFull) {
      const words = dictFull.split(' ');
      for (let i = 0; i < words.length; i++) {
        addScore(words[i], 1520 - i * 16, fullConsumed);
      }
    }

    // 3. 混输全拼+简拼直接命中（如 biang -> 变革/变更/边个，gansm -> 干什么，malat -> 麻辣烫，fyu -> 鲱鱼）
    const collHyb = COLLOQUIAL_HYBRID.get(q);
    if (collHyb) {
      for (let i = 0; i < collHyb.length; i++) {
        addScore(collHyb[i], 1490 - i * 15, fullConsumed);
      }
    }
    const dictHyb = loaded?.hybridIndex.get(q);
    if (dictHyb) {
      for (let i = 0; i < dictHyb.length; i++) {
        addScore(dictHyb[i], 1450 - i * 14, fullConsumed);
      }
    }

    // 4. 简拼首字母精准匹配（如 dbq -> 对不起，sm -> 什么，ml -> 麻辣，nh -> 你好，xlh -> 西兰花）
    //    注意：当输入本身就是一个合法单音节（如 la / yi / ni / ma）时，单字优先于两字母简拼，避免“淤泥”压过“一”或“两岸”压过“拉”
    const isSingleExactSyl = segs.length === 1 && isValidSyllable(q);
    const collInit = COLLOQUIAL_INITIALS.get(q);
    if (collInit && !isSingleExactSyl) {
      for (let i = 0; i < collInit.length; i++) {
        addScore(collInit[i], 1440 - i * 15, fullConsumed);
      }
    }
    const initHits = loaded?.initialsIndex.get(q);
    if (initHits && !isSingleExactSyl) {
      for (let i = 0; i < initHits.length; i++) {
        addScore(initHits[i], 1320 - i * 14, fullConsumed);
      }
    }

    // 5. 应用食品库与高频扩展词库匹配（按首字母分桶 O(k)，含简拼+全拼混输，如 fyu -> 鲱鱼）
    const bucket = getPhraseBucketByFirstChar(phraseIndex, q[0]);
    for (let bi = 0; bi < bucket.length; bi++) {
      const { entry, origIndex } = bucket[bi];
      const orderPenalty = origIndex * 0.06;
      if (entry.fullPy === q) {
        addScore(entry.text, 1500 - orderPenalty, fullConsumed);
      } else if (entry.fullPy.startsWith(q)) {
        addScore(entry.text, 1220 - entry.text.length * 6 - orderPenalty, fullConsumed);
      } else if (entry.initials === q) {
        addScore(entry.text, 1300 - entry.text.length * 5 - orderPenalty, fullConsumed);
      } else if (entry.initials.startsWith(q)) {
        addScore(entry.text, 960 - entry.text.length * 6 - orderPenalty, fullConsumed);
      } else if (entry.syllables.length >= 2 && entry.syllables.length <= 5) {
        const hyb = matchHybridSyllables(q, entry.syllables);
        if (hyb >= 76) {
          addScore(entry.text, 1200 + hyb - entry.text.length * 6 - orderPenalty, fullConsumed);
        }
      }
    }

    // 6. 未说完词语前缀补全（例如输入 xihong -> 西红柿，duibu -> 对不起，mala -> 麻辣烫）
    if (q.length >= 3) {
      const p2 = q.slice(0, 2);
      const cPref = COLLOQUIAL_PREFIX2.get(p2);
      if (cPref) {
        for (let i = 0; i < cPref.length; i++) {
          const [k, ws] = cPref[i];
          if (k.length > q.length && k.startsWith(q)) {
            const extra = k.length - q.length;
            for (let wi = 0; wi < Math.min(2, ws.length); wi++) {
              addScore(ws[wi], 1425 - extra * 8 - wi * 14, fullConsumed);
            }
          }
        }
      }
      const dPref = loaded?.prefix2Index.get(p2);
      if (dPref) {
        let added = 0;
        for (let i = 0; i < dPref.length && added < 6; i++) {
          const [k, wsStr] = dPref[i];
          if (k.length > q.length && k.length <= q.length + 5 && k.startsWith(q)) {
            const extra = k.length - q.length;
            const ws = wsStr.split(' ');
            addScore(ws[0], 1315 - extra * 12 - added * 10, fullConsumed);
            added++;
          }
        }
      }
    }

    // 7. 通用长句/混输 Beam Search 解码（同时产出整句候选 + 各中间断点预选候选）
    const beamTopFull: string[] = [];
    if (segs.length >= 2) {
      const dp = decodeMixedPinyinBeam(segs, loaded);
      const N = dp.length - 1;

      // 7a. 整串全消费候选（dp[N]）：如 你在干什么、边个边个面、变更变更面、变革变革面
      const fullBeams = dp[N] ?? [];
      for (let i = 0; i < Math.min(8, fullBeams.length); i++) {
        const b = fullBeams[i];
        const sc = i === 0 ? 1500 : 1445 - (i - 1) * 20;
        addScore(b.text, sc, fullConsumed);
        if (i < 2) beamTopFull.push(b.text);
      }

      // 7b. 中间各前缀断点候选（dp[k], k = N-1..2）：支持多段预选并把剩余拼音作为下轮猜测对象！
      // 例如：nizaigansm -> 你在干啥(m)、你在干(sm)、你在/腻在(gansm)
      //      biangbiangmian -> 变革/变更/边个(biangmian)、边个边个/变更变更(mian)
      for (let k = N - 1; k >= 2; k--) {
        const prefixBeams = dp[k];
        if (!prefixBeams || prefixBeams.length === 0) continue;
        const consumed = endOffsets[k - 1] ?? segs.slice(0, k).join('').length;
        const cap = k === 2 ? 5 : 3;
        for (let i = 0; i < Math.min(cap, prefixBeams.length); i++) {
          const b = prefixBeams[i];
          const baseSc = k === N - 1 ? 1435 : k === 2 ? 1428 : 1395;
          addScore(b.text, baseSc - i * 14, consumed);
        }
      }
    }

    // 8. 智能未说完句尾延续预测（紧跟首条完整候选，如 你在干什么 -> 你在干什么呢 / 你在干什么呀 / 你在干什么啊）
    const continuationSeeds: string[] = [];
    const pushSeed = (s: string) => {
      if (s && !continuationSeeds.includes(s)) continuationSeeds.push(s);
    };
    if (collFull?.[0]) pushSeed(collFull[0]);
    if (dictFull) pushSeed(dictFull.split(' ')[0]);
    for (const s of beamTopFull) pushSeed(s);
    for (let si = 0; si < Math.min(2, continuationSeeds.length); si++) {
      const conts = generateSentenceContinuations(continuationSeeds[si]);
      for (let ci = 0; ci < conts.length; ci++) {
        addScore(conts[ci], 1484 - si * 46 - ci * 10, fullConsumed);
      }
    }

    // 9. 精确单音节全量新华字典汉字（例如 "la" -> 拉、辣、啦…；"yi" -> 一、以、意…，最多前 100 个）
    const exactChars = getCharPoolForSyllable(q);
    if (exactChars) {
      const cap = Math.min(limit, exactChars.length);
      for (let i = 0; i < cap; i++) {
        addScore(exactChars[i], 1420 - i * 5, fullConsumed);
      }
    }

    // 10. 首音节全量新华单字（支持逐字预选！例如输入 mala -> 给出 ma 全部单字，点“麻”仅消费前 2 位留下 la）
    if (segs.length >= 2) {
      const firstSeg = segs[0];
      const firstConsumed = endOffsets[0] ?? firstSeg.length;
      const firstPool =
        getCharPoolForSyllable(firstSeg) ||
        (firstSeg.length === 1 ? INITIAL_TOP_CHARS[firstSeg] ?? '' : '');
      if (firstPool) {
        const cap = Math.min(limit, firstPool.length);
        for (let i = 0; i < cap; i++) {
          addScore(firstPool[i], 1120 - i * 4.5, firstConsumed);
        }
      }
    }

    // 11. 前缀音节单字补充（如输入 "fe" -> fei/fen/feng；或单音节候选不足 100 个时补齐相关音节字）
    if (scored.size < limit) {
      const charMap = loaded?.chars ?? PINYIN_CHAR_MAP;
      for (const [py, chars] of Object.entries(charMap)) {
        if (py.startsWith(q) && py !== q) {
          const perSyl = exactChars ? 6 : 14;
          for (let j = 0; j < Math.min(perSyl, chars.length); j++) {
            addScore(chars[j], 780 - j * 8 - (py.length - q.length) * 12, fullConsumed);
          }
        }
      }
    }
  }

  return Array.from(scored.entries())
    .sort((a, b) => b[1].score - a[1].score)
    .slice(0, limit)
    .map(([text, meta]) => ({ text, consumedLen: meta.consumedLen }));
}

export function queryPinyinCandidates(
  rawPy: string,
  phraseIndex: PhraseEntry[],
  limit = 100
): string[] {
  return queryPinyinCandidatesRich(rawPy, phraseIndex, limit).map((c) => c.text);
}

/**
 * 9 键 T9 数字 -> 字母映射
 */
export const T9_DIGIT_MAP: Record<string, string> = {
  '2': 'abc',
  '3': 'def',
  '4': 'ghi',
  '5': 'jkl',
  '6': 'mno',
  '7': 'pqrs',
  '8': 'tuv',
  '9': 'wxyz',
};

/**
 * 9 键 T9 富候选查询（接入 48,000 现代汉语词库 + 20,856 新华字典全字库 + 逐字预选消费长度，最多 100 个候选）
 */
export function queryT9PinyinRich(
  digits: string,
  phraseIndex: PhraseEntry[],
  selectedSyllable?: string | null,
  limit = 100
): { syllables: string[]; candidates: ImeCandidateItem[] } {
  const clean = digits.replace(/[^2-9]/g, '');
  if (!clean) return { syllables: [], candidates: [] };

  const loaded = getLoadedPinyinDict();
  const exactSyllables = EXACT_T9_SYLLABLE_MAP.get(clean) ?? [];
  const prefixSyllables: string[] = [];
  for (let i = 0; i < SYLLABLE_T9_LIST.length && prefixSyllables.length < 12; i++) {
    const item = SYLLABLE_T9_LIST[i];
    if (item.t9.startsWith(clean) && item.t9 !== clean) {
      prefixSyllables.push(item.syl);
    }
  }

  const headSyllables: string[] = [];
  if (clean.length >= 2) {
    for (let len = Math.min(clean.length, 6); len >= 1; len--) {
      const sub = clean.slice(0, len);
      const hits = EXACT_T9_SYLLABLE_MAP.get(sub);
      if (hits) {
        for (let j = 0; j < hits.length; j++) {
          if (!exactSyllables.includes(hits[j]) && !headSyllables.includes(hits[j])) {
            headSyllables.push(hits[j]);
          }
        }
      }
    }
  }

  const syllables = [...exactSyllables, ...prefixSyllables, ...headSyllables].slice(0, 14);

  // 若用户在左侧音节栏点了某个音节（例如 6252 点了 ma），返回该音节全部新华字，且 consumedLen 仅为该音节长度（2），选字后自动保留剩余 52！
  if (selectedSyllable) {
    const consumed = Math.min(clean.length, selectedSyllable.length);
    const pool = getCharPoolForSyllable(selectedSyllable);
    const scored = new Map<string, number>();
    for (let i = 0; i < Math.min(limit, pool.length); i++) {
      const ch = pool[i];
      scored.set(ch, 1200 - i * 5 + Math.min(360, getImeCandidateBoost(ch)));
    }
    return {
      syllables,
      candidates: Array.from(scored.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, limit)
        .map(([text]) => ({ text, consumedLen: consumed })),
    };
  }

  const scored = new Map<string, { score: number; consumedLen: number }>();
  const addScore = (text: string, baseScore: number, consumedLen: number) => {
    if (!text) return;
    const boost = Math.min(360, getImeCandidateBoost(text));
    const total = baseScore + boost;
    const prev = scored.get(text);
    if (!prev || total > prev.score) {
      scored.set(text, { score: total, consumedLen });
    }
  };

  // 1. 单按键时优先常用单字 + 该键对应字母的新华字
  if (clean.length === 1) {
    const letters = T9_DIGIT_MAP[clean] ?? '';
    for (let li = 0; li < letters.length; li++) {
      const chars = INITIAL_TOP_CHARS[letters[li]] ?? '';
      for (let ci = 0; ci < chars.length; ci++) {
        addScore(chars[ci], 1100 - ci * 7 - li * 4, 1);
      }
    }
  }

  // 2. 48,000 现代汉语词典整词 T9 精准匹配（如 3842874 -> 对不起，6252 -> 麻辣，64426 -> 你好）
  if (loaded) {
    const exactKeys = loaded.t9PhraseIndex.get(clean);
    if (exactKeys) {
      for (let ki = 0; ki < exactKeys.length; ki++) {
        const wordsStr = loaded.phrases[exactKeys[ki]];
        if (!wordsStr) continue;
        const words = wordsStr.split(' ');
        for (let wi = 0; wi < words.length; wi++) {
          addScore(words[wi], 1500 - ki * 12 - wi * 16, clean.length);
        }
      }
    }

    // 前段多音节 T9 词组预选（如输入 62528264 时先出 麻辣 消费前 4 位）
    if (clean.length >= 4) {
      for (let prefixLen = clean.length - 1; prefixLen >= 3; prefixLen--) {
        const subDigits = clean.slice(0, prefixLen);
        const subKeys = loaded.t9PhraseIndex.get(subDigits);
        if (!subKeys) continue;
        for (let ki = 0; ki < Math.min(4, subKeys.length); ki++) {
          const wordsStr = loaded.phrases[subKeys[ki]];
          if (!wordsStr) continue;
          const words = wordsStr.split(' ');
          for (let wi = 0; wi < Math.min(3, words.length); wi++) {
            addScore(words[wi], 1220 + prefixLen * 12 - ki * 10 - wi * 12, prefixLen);
          }
        }
      }
    }
  }

  // 3. 食品库与高频扩展词库 T9 匹配
  for (let i = 0; i < phraseIndex.length; i++) {
    const entry = phraseIndex[i];
    const penalty = i * 0.05;
    if (entry.fullT9 === clean) {
      addScore(entry.text, 1460 - penalty, clean.length);
    } else if (clean.length >= 2 && entry.initT9 === clean) {
      addScore(entry.text, 1120 - penalty, clean.length);
    } else if (entry.fullT9.startsWith(clean)) {
      addScore(entry.text, 960 - entry.text.length * 6 - penalty, clean.length);
    } else if (clean.length >= 2 && entry.initT9.startsWith(clean)) {
      addScore(entry.text, 880 - entry.text.length * 6 - penalty, clean.length);
    } else if (clean.length >= 3 && entry.syllablesT9.length >= 2 && entry.syllablesT9.length <= 4) {
      const hyb = matchHybridT9(clean, entry.syllablesT9);
      if (hyb >= 76) {
        addScore(entry.text, 920 + hyb - entry.text.length * 6 - penalty, clean.length);
      }
    }
  }

  // 4. 精确音节单字（消费全部数字）与首音节单字（仅消费首音节长度，支持 9 键逐字预选！）
  for (let i = 0; i < exactSyllables.length; i++) {
    const chars = getCharPoolForSyllable(exactSyllables[i]);
    const cap = Math.min(limit, chars.length);
    for (let j = 0; j < cap; j++) {
      addScore(chars[j], 1300 - i * 14 - j * 5, clean.length);
    }
  }

  for (let i = 0; i < Math.min(headSyllables.length, 6); i++) {
    const syl = headSyllables[i];
    const chars = getCharPoolForSyllable(syl);
    const consumed = Math.min(clean.length, syl.length);
    const cap = Math.min(40, chars.length);
    for (let j = 0; j < cap; j++) {
      addScore(chars[j], 1060 - i * 14 - j * 5, consumed);
    }
  }

  if (scored.size < limit) {
    for (let i = 0; i < Math.min(prefixSyllables.length, 6); i++) {
      const chars = getCharPoolForSyllable(prefixSyllables[i]);
      for (let j = 0; j < Math.min(12, chars.length); j++) {
        addScore(chars[j], 820 - i * 10 - j * 6, clean.length);
      }
    }
  }

  return {
    syllables,
    candidates: Array.from(scored.entries())
      .sort((a, b) => b[1].score - a[1].score)
      .slice(0, limit)
      .map(([text, meta]) => ({ text, consumedLen: meta.consumedLen })),
  };
}

export function queryT9Pinyin(
  digits: string,
  phraseIndex: PhraseEntry[],
  selectedSyllable?: string | null,
  limit = 100
): { syllables: string[]; candidates: string[] } {
  const res = queryT9PinyinRich(digits, phraseIndex, selectedSyllable, limit);
  return {
    syllables: res.syllables,
    candidates: res.candidates.map((c) => c.text),
  };
}
