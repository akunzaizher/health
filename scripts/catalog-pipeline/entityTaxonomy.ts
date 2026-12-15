import type { BrandEntityKind } from '../../src/types/health';

export interface CanonicalEntityResult {
  brand: string;
  kind: BrandEntityKind;
  aliases: string[];
}

/**
 * 严格拦截的 B2B 餐饮供应链/批发分销商黑名单（非消费者终端门店，不纳入食品库）：
 * 例如 Sysco、US Foods、Gordon Food Service、Performance Food Group 等。
 */
export const B2B_WHOLESALER_BLOCKLIST_RE =
  /\b(sysco|us\s+foods|u\.?s\.?\s+foodservice|gordon\s+food\s+service|performance\s+food|ben\s+e\.?\s+keith|shamrock\s+foods|dot\s+foods|reinhart\s+food|cheney\s+brothers|mclane\s+foodservice|labatt\s+food|restaurant\s+depot|aramark|sodexo|compass\s+group|foodservice|food\s+service|wholesale\s+grocer(?:s|y)?|wholesale\s+club\s+supply|institutional|cash\s*&\s*carry\s+wholesale|pfg\s+customized|nicholas\s+&\s+company|maines\s+paper|harvest\s+value|west\s+creek|roma\s+food|silver\s+source|piancone|bravissimo\s+foodservice|monarch\s+foodservice|rykos|unfi\s+wholesale)\b/i;

/**
 * 已知门店/商超/便利店/药妆/折扣店/连锁餐饮 -> 规范实体映射表。
 * 键为小写清洗后的 brandOwner / brandName / 自有子品牌名；
 * 遵循「商超自有子品牌统一归并至母商超名下」以及「有公认中文名用中文，无公认中文名保留官方英文原名」规则。
 */
interface StoreCanonicalSpec {
  brand: string;
  aliases: string[];
  /** 匹配的 brandOwner / brandName / private label 关键词（全词精确匹配小写后） */
  keys: string[];
}

const STORE_SPECS: StoreCanonicalSpec[] = [
  // ================= 国内及亚洲商超/便利店/餐饮/茶饮 =================
  {
    brand: '沃尔玛',
    aliases: ['Walmart', 'Great Value', 'Marketside'],
    keys: [
      'walmart',
      'wal-mart',
      'wal-mart stores',
      'wal-mart stores, inc.',
      'walmart inc',
      'walmart inc.',
      'great value',
      'marketside',
      "sam's choice",
      'sams choice',
      'bettergoods',
      'equate',
      'freshness guaranteed',
      'ol roy',
      '惠宜',
      '沃尔玛',
    ],
  },
  {
    brand: '山姆',
    aliases: ["Sam's Club", "Member's Mark"],
    keys: [
      "sam's club",
      'sams club',
      "member's mark",
      'members mark',
      "sam's west",
      'sams west',
      '山姆',
      '山姆会员商店',
    ],
  },
  {
    brand: '开市客',
    aliases: ['Costco', 'Kirkland Signature'],
    keys: [
      'costco',
      'costco wholesale',
      'costco wholesale corporation',
      'costco companies',
      'costco companies inc.',
      'kirkland',
      'kirkland signature',
      '开市客',
    ],
  },
  {
    brand: '盒马',
    aliases: ['Freshippo', 'Hema'],
    keys: ['盒马', '盒马鲜生', '盒马工坊', '盒马max', 'freshippo', 'hema'],
  },
  {
    brand: '胖东来',
    aliases: ['DL', 'Pangdonglai'],
    keys: ['胖东来', 'dl', 'dl自由爱'],
  },
  {
    brand: '大润发',
    aliases: ['RT-Mart'],
    keys: ['大润发', 'rt-mart', 'rt mart', '大拇指'],
  },
  {
    brand: '永辉',
    aliases: ['Yonghui'],
    keys: ['永辉', '永辉超市', '永辉优选', '馋大狮', 'yonghui'],
  },
  {
    brand: '永旺',
    aliases: ['AEON', 'Topvalu'],
    keys: ['aeon', 'aeon co.', 'topvalu', 'topvalu bestprice', 'topvalu greeneye', '永旺', '特慧优'],
  },
  {
    brand: '7-11',
    aliases: ['7-Eleven', 'Seven & i', '7-Select'],
    keys: [
      '7-eleven',
      '7-eleven, inc.',
      '7 eleven',
      '7-select',
      '7 select',
      'seven & i',
      'seven premium',
      'seven-eleven',
      '711',
      '7-11',
    ],
  },
  {
    brand: '罗森',
    aliases: ['Lawson'],
    keys: ['lawson', 'lawson select', '罗森'],
  },
  {
    brand: '全家',
    aliases: ['FamilyMart'],
    keys: ['familymart', 'family mart', 'famima', '全家', '湃客咖啡'],
  },
  {
    brand: '无印良品',
    aliases: ['MUJI'],
    keys: ['muji', 'ryohin keikaku', '无印良品'],
  },
  {
    brand: '宜家',
    aliases: ['IKEA'],
    keys: ['ikea', 'ikea food', '宜家'],
  },
  {
    brand: '家乐福',
    aliases: ['Carrefour'],
    keys: [
      'carrefour',
      'carrefour bio',
      'carrefour classic',
      'carrefour extra',
      'carrefour selection',
      'carrefour sensation',
      'reflets de france',
      'simpl',
      'terre d italia',
      '家乐福',
    ],
  },
  {
    brand: '欧尚',
    aliases: ['Auchan'],
    keys: ['auchan', 'auchan bio', 'auchan gourmet', 'pouce', 'mmm!', '欧尚'],
  },
  {
    brand: '奥乐齐',
    aliases: ['ALDI', 'Simply Nature'],
    keys: [
      'aldi',
      'aldi inc',
      'aldi inc.',
      'aldi-grocery',
      'aldi-benner',
      'aldi-benner company',
      'simply nature',
      'specially selected',
      "clancy's",
      'clancys',
      'millville',
      'friendly farms',
      'happy farms',
      'park street deli',
      "benton's",
      'bentons',
      'choceur',
      'moser roth',
      'elevation',
      'fit & active',
      "l'oven fresh",
      "baker's corner",
      "season's choice",
      'earth grown',
      'livegfree',
      'southern grove',
      "burman's",
      'tuscan garden',
      'priano',
      'reggano',
      "mama cozzi's",
      'deutsche kuche',
      '奥乐齐',
    ],
  },
  {
    brand: '屈臣氏',
    aliases: ['Watsons'],
    keys: ['watsons', 'a.s. watsons', '屈臣氏'],
  },
  {
    brand: '大华超市',
    aliases: ['99 Ranch Market'],
    keys: ['99 ranch', '99 ranch market', 'tawa supermarket', '大华超市'],
  },
  {
    brand: '唐吉诃德',
    aliases: ['Don Quijote', 'Jonetsu Kakaku'],
    keys: ['don quijote', 'donki', 'jonetsu kakaku', '唐吉诃德'],
  },
  {
    brand: '麦当劳',
    aliases: ["McDonald's"],
    keys: ["mcdonald's", 'mcdonalds', "mcdonald's corporation", '麦当劳'],
  },
  {
    brand: '肯德基',
    aliases: ['KFC'],
    keys: ['kfc', 'kentucky fried chicken', '肯德基'],
  },
  {
    brand: '汉堡王',
    aliases: ['Burger King'],
    keys: ['burger king', 'burger king corporation', '汉堡王'],
  },
  {
    brand: '必胜客',
    aliases: ['Pizza Hut'],
    keys: ['pizza hut', '必胜客'],
  },
  {
    brand: '赛百味',
    aliases: ['Subway'],
    keys: ['subway', 'subway restaurants', '赛百味'],
  },
  {
    brand: '星巴克',
    aliases: ['Starbucks'],
    keys: ['starbucks', 'starbucks coffee', 'starbucks coffee company', '星巴克'],
  },
  {
    brand: '达美乐',
    aliases: ["Domino's"],
    keys: ["domino's", 'dominos', "domino's pizza", '达美乐'],
  },
  {
    brand: '棒约翰',
    aliases: ["Papa John's"],
    keys: ["papa john's", 'papa johns', '棒约翰'],
  },
  {
    brand: '塔可钟',
    aliases: ['Taco Bell'],
    keys: ['taco bell', '塔可钟'],
  },
  {
    brand: '唐恩都乐',
    aliases: ["Dunkin'", 'Dunkin Donuts'],
    keys: ['dunkin', "dunkin'", "dunkin' donuts", 'dunkin donuts', '唐恩都乐'],
  },
  {
    brand: '天好咖啡',
    aliases: ['Tim Hortons'],
    keys: ['tim hortons', 'tims', '天好咖啡'],
  },
  {
    brand: '皮爷咖啡',
    aliases: ["Peet's Coffee"],
    keys: ["peet's", "peet's coffee", 'peets', '皮爷咖啡'],
  },
  {
    brand: '咖世家',
    aliases: ['Costa Coffee'],
    keys: ['costa', 'costa coffee', '咖世家'],
  },
  {
    brand: '普雷特',
    aliases: ['Pret A Manger'],
    keys: ['pret a manger', 'pret', '普雷特'],
  },
  {
    brand: '昔客堡',
    aliases: ['Shake Shack'],
    keys: ['shake shack', '昔客堡'],
  },
  {
    brand: '博派炸鸡',
    aliases: ['Popeyes'],
    keys: ['popeyes', 'popeyes louisiana kitchen', '博派炸鸡'],
  },
  {
    brand: '冰雪皇后',
    aliases: ['Dairy Queen', 'DQ'],
    keys: ['dairy queen', 'dq', '冰雪皇后'],
  },
  {
    brand: '玛莎百货',
    aliases: ['Marks & Spencer', 'M&S'],
    keys: ['marks & spencer', 'marks and spencer', 'marks-spencer', 'marks-and-spencer', 'marks & spencer food', 'm&s', 'm&s food', '玛莎百货'],
  },
  {
    brand: '维特罗斯',
    aliases: ['Waitrose'],
    keys: ['waitrose', 'waitrose & partners', 'essential waitrose', 'waitrose duchy organic', '维特罗斯'],
  },
  {
    brand: '乔氏超市',
    aliases: ["Trader Joe's"],
    keys: ["trader joe's", 'trader joes', "trader joe's company", '乔氏超市'],
  },
  {
    brand: '全食超市',
    aliases: ['Whole Foods Market', '365 Everyday Value'],
    keys: [
      'whole foods',
      'whole foods market',
      'whole foods market, inc.',
      '365 everyday value',
      '365 by whole foods market',
      '365 whole foods market',
      '全食超市',
    ],
  },
  {
    brand: '麦德龙',
    aliases: ['METRO', 'ARO'],
    keys: ['麦德龙', 'metro chef', 'metro professional', 'fine life'],
  },

  // ================= 北美大型商超、区域连锁超市、药妆与折扣店 =================
  {
    brand: 'Target',
    aliases: ['Target', 'Good & Gather', 'Market Pantry'],
    keys: [
      'target',
      'target stores',
      'target corporation',
      'good & gather',
      'good and gather',
      'market pantry',
      'favorite day',
      'archer farms',
      'simply balanced',
      'dealworthy',
    ],
  },
  {
    brand: 'Kroger',
    aliases: ['Kroger', 'Simple Truth', 'Private Selection'],
    keys: [
      'kroger',
      'the kroger co.',
      'the kroger co',
      'kroger co.',
      'simple truth',
      'simple truth organic',
      'private selection',
      'psst...',
      'smart way',
      'heritage farm',
      'ralphs',
      'fred meyer',
      'king soopers',
      "fry's food",
      "smith's food",
      'qfc',
      'dillons',
      'harris teeter',
      'harris teeter, inc.',
      "roundy's",
      "mariano's",
      'pick n save',
      'metro market',
      'pay less',
      'city market',
      'jay c',
    ],
  },
  {
    brand: 'Albertsons',
    aliases: ['Albertsons', 'Safeway', 'Signature SELECT', 'O Organics'],
    keys: [
      'albertsons',
      'albertsons companies',
      'albertsons companies, inc.',
      'lucerne foods',
      'lucerne foods, inc',
      'lucerne',
      'safeway',
      'safeway, inc.',
      'safeway inc',
      'safeway fresh foods',
      'signature select',
      'signature cafe',
      'signature kitchens',
      'signature farms',
      'o organics',
      'open nature',
      'value corner',
      'waterfront bistro',
      'primo taglio',
      'debi lilly design',
      'vons',
      'jewel-osco',
      'acme markets',
      "shaw's",
      'randalls',
      'tom thumb',
      'united supermarkets',
      'pavilions',
      'carrs',
      'star market',
      'star markets',
      'star markets co.',
    ],
  },
  {
    brand: 'Publix',
    aliases: ['Publix', 'GreenWise'],
    keys: ['publix', 'publix super markets', 'publix super markets, inc.', 'greenwise', 'publix premium'],
  },
  {
    brand: 'H-E-B',
    aliases: ['H-E-B', 'Central Market', 'Hill Country Fare'],
    keys: [
      'h-e-b',
      'heb',
      'h.e.b.',
      'h-e-b grocery',
      'h-e-b grocery company',
      'h e butt',
      'h e butt grocery',
      'h e butt grocery company',
      'central market',
      'hill country fare',
      'mi tienda',
      'higher harvest',
      'h-e-b organics',
      'h-e-b select ingredients',
    ],
  },
  {
    brand: 'Meijer',
    aliases: ['Meijer', 'True Goodness'],
    keys: ['meijer', 'meijer, inc.', 'meijer inc', 'true goodness', "frederik's by meijer", 'purple cow'],
  },
  {
    brand: 'Wegmans',
    aliases: ['Wegmans'],
    keys: ['wegmans', 'wegmans food markets', 'wegmans food markets, inc.'],
  },
  {
    brand: 'Hy-Vee',
    aliases: ['Hy-Vee', 'HealthMarket'],
    keys: ['hy-vee', 'hy-vee, inc.', 'hyvee', 'healthmarket', 'hy-vee short cuts', 'good grins'],
  },
  {
    brand: 'Sprouts',
    aliases: ['Sprouts Farmers Market'],
    keys: ['sprouts', 'sprouts farmers market', 'sprouts farmers market, inc.'],
  },
  {
    brand: 'Food Lion',
    aliases: ['Food Lion', "Nature's Promise"],
    keys: [
      'food lion',
      'food lion, llc',
      'food town stores',
      'food town stores inc.',
      'delhaize america',
      'ahold',
      'ahold usa',
      'ahold usa, inc.',
      'ahold delhaize',
      "nature's promise",
      'natures promise',
      'taste of inspirations',
      'my essentials',
    ],
  },
  {
    brand: 'Giant Food',
    aliases: ['Giant Food', 'Stop & Shop', 'Hannaford'],
    keys: ['giant food', 'giant of maryland', 'giant food stores', 'stop & shop', 'hannaford', 'hannaford bros'],
  },
  {
    brand: 'Giant Eagle',
    aliases: ['Giant Eagle', 'Market District'],
    keys: ['giant eagle', 'giant eagle, inc.', 'market district', "nature's basket"],
  },
  {
    brand: 'ShopRite',
    aliases: ['ShopRite', 'Bowl & Basket', 'Wakefern'],
    keys: [
      'shoprite',
      'wakefern',
      'wakefern food',
      'wakefern food corporation',
      'bowl & basket',
      'wholesome pantry',
      'price rite',
    ],
  },
  {
    brand: 'Weis Markets',
    aliases: ['Weis Markets', 'Weis Quality'],
    keys: ['weis', 'weis markets', 'weis markets, inc.', 'weis quality', 'weis five star'],
  },
  {
    brand: 'Schnucks',
    aliases: ['Schnucks'],
    keys: ['schnucks', 'schnuck markets', 'schnuck markets, inc.', 'cooks by schnucks'],
  },
  {
    brand: 'Winn-Dixie',
    aliases: ['Winn-Dixie', 'SE Grocers'],
    keys: [
      'winn-dixie',
      'winn dixie',
      'winn-dixie stores',
      'winn-dixie stores, inc.',
      'se grocers',
      'southeastern grocers',
      'southeastern grocers, llc',
      'bi-lo',
      'harveys supermarket',
      'fresco y mas',
    ],
  },
  // 增补 USDA 实测高频区域商超、便利店与烘焙连锁
  { brand: 'Supervalu', aliases: ['Supervalu'], keys: ['supervalu', 'supervalu, inc.', 'supervalu inc'] },
  {
    brand: 'Fresh & Easy',
    aliases: ['Fresh & Easy'],
    keys: ['fresh & easy', 'fresh&easy', 'fresh & easy, llc', 'fresh & easy neighborhood market', 'fresh & easy neighborhood market, inc.'],
  },
  { brand: "Coborn's", aliases: ["Coborn's"], keys: ["coborn's", "coborn's incorporated", 'coborns'] },
  { brand: 'Fairway Market', aliases: ['Fairway Market'], keys: ['fairway', 'fairway market', 'fairway operating', 'fairway operating corp.'] },
  { brand: 'Haggen', aliases: ['Haggen'], keys: ['haggen', 'haggen inc.'] },
  { brand: 'Fiesta Mart', aliases: ['Fiesta Mart'], keys: ['fiesta mart', 'fiesta mart inc.'] },
  { brand: 'Homeland', aliases: ['Homeland Stores'], keys: ['homeland', 'homeland stores', 'homeland stores, inc.'] },
  { brand: 'Brookshire Brothers', aliases: ['Brookshire Brothers'], keys: ['brookshire brothers', 'brookshire brothers, ltd'] },
  { brand: "Mollie Stone's", aliases: ["Mollie Stone's Markets"], keys: ["mollie stone's", "mollie stone's markets"] },
  { brand: 'Cardenas Markets', aliases: ['Cardenas Markets'], keys: ['cardenas', 'cardenas markets'] },
  { brand: 'World Market', aliases: ['World Market'], keys: ['world market', 'cost plus world market'] },
  { brand: 'Key Food', aliases: ['Key Food'], keys: ['key food', 'key food stores'] },
  { brand: "Shop 'n Save", aliases: ["Shop 'n Save"], keys: ["shop 'n save", 'shop n save'] },
  { brand: 'Mapco Express', aliases: ['Mapco'], keys: ['mapco', 'mapco express'] },
  { brand: 'Yesway', aliases: ['Yesway', "Allsup's"], keys: ['yesway', 'bw gas and convenience', "allsup's"] },
  { brand: 'Holiday Stationstores', aliases: ['Holiday Stationstores'], keys: ['holiday stationstores', 'fairway foods inc.'] },
  { brand: 'Festival Foods', aliases: ['Festival Foods'], keys: ['festival foods', 'skogen festival foods'] },
  { brand: "BJ's Wholesale Club", aliases: ["BJ's", 'Wellsley Farms'], keys: ["bj's", "bj's wholesale club", 'wellsley farms', 'berkley jensen'] },
  { brand: 'Save Mart', aliases: ['Save Mart', 'Lucky Supermarkets'], keys: ['save mart', 'save mart supermarkets', 'super store industries', 'sunny select'] },
  { brand: 'Vallarta Supermarkets', aliases: ['Vallarta'], keys: ['vallarta', 'vallarta supermarkets'] },
  { brand: 'Superior Grocers', aliases: ['Superior Grocers'], keys: ['superior grocers'] },
  { brand: 'Earth Fare', aliases: ['Earth Fare'], keys: ['earth fare'] },
  { brand: 'Stew Leonard\'s', aliases: ["Stew Leonard's"], keys: ["stew leonard's", 'stew leonards'] },
  { brand: "Gelson's", aliases: ["Gelson's Markets"], keys: ["gelson's", 'gelsons'] },
  { brand: "Kowalski's", aliases: ["Kowalski's Markets"], keys: ["kowalski's", "kowalski's markets"] },
  { brand: 'Metropolitan Market', aliases: ['Metropolitan Market'], keys: ['metropolitan market'] },
  { brand: "Zupan's", aliases: ["Zupan's Markets"], keys: ["zupan's", "zupan's markets"] },
  { brand: "Redner's", aliases: ["Redner's Markets"], keys: ["redner's", "redner's markets"] },
  { brand: "Reasor's", aliases: ["Reasor's"], keys: ["reasor's", 'reasors'] },
  { brand: 'Schwartz Brothers Bakery', aliases: ['Schwartz Brothers Bakery'], keys: ['schwartz brothers bakery'] },
  { brand: 'La Brea Bakery', aliases: ['La Brea Bakery'], keys: ['la brea bakery'] },
  { brand: 'Grand Central Bakery', aliases: ['Grand Central Bakery'], keys: ['grand central bakery', 'the grand central bakery'] },
  { brand: 'Golden Krust', aliases: ['Golden Krust Caribbean Bakery'], keys: ['golden krust', 'golden krust caribbean bakery'] },
  { brand: "Junior's", aliases: ["Junior's Restaurant & Bakery"], keys: ["junior's", "junior's restaurant & bakery"] },
  // 增补全球主流连锁商超/药妆（英/法/德/西/意/荷/比/瑞/奥/波/葡/爱/北欧/澳/新/加/新/港/日/韩）
  { brand: 'Ocado', aliases: ['Ocado'], keys: ['ocado'] },
  { brand: 'SPAR', aliases: ['SPAR', 'Eurospar', 'Interspar'], keys: ['spar', 'eurospar', 'interspar', 'despar'] },
  { brand: 'Farmfoods', aliases: ['Farmfoods'], keys: ['farmfoods'] },
  { brand: 'Nisa', aliases: ['Nisa Local'], keys: ['nisa', 'nisa local'] },
  { brand: 'Dunnes Stores', aliases: ['Dunnes Stores'], keys: ['dunnes', 'dunnes stores'] },
  { brand: 'Centra', aliases: ['Centra'], keys: ['centra'] },
  { brand: 'Cora', aliases: ['Cora'], keys: ['cora'] },
  { brand: 'Grand Frais', aliases: ['Grand Frais'], keys: ['grand frais'] },
  { brand: 'La Vie Claire', aliases: ['La Vie Claire'], keys: ['la vie claire'] },
  { brand: 'Supermarché Match', aliases: ['Match'], keys: ['supermarche match', 'match'] },
  { brand: 'G20', aliases: ['Supermarché G20'], keys: ['g20'] },
  { brand: 'Billa', aliases: ['Billa', 'Merkur'], keys: ['billa', 'billa plus', 'merkur'] },
  { brand: 'Hofer', aliases: ['Hofer'], keys: ['hofer'] },
  { brand: 'MPreis', aliases: ['MPreis'], keys: ['mpreis'] },
  { brand: 'Tegut', aliases: ['Tegut'], keys: ['tegut'] },
  { brand: 'Globus', aliases: ['Globus'], keys: ['globus'] },
  { brand: 'Norma', aliases: ['Norma'], keys: ['norma'] },
  { brand: 'Müller', aliases: ['Mueller', 'Müller'], keys: ['muller', 'müller', 'mueller'] },
  { brand: 'Denn\'s Biomarkt', aliases: ["Denn's Biomarkt", 'Dennree'], keys: ["denn's", 'denns biomarkt', 'dennree'] },
  { brand: 'Budni', aliases: ['Budni'], keys: ['budni'] },
  { brand: 'Volg', aliases: ['Volg'], keys: ['volg'] },
  { brand: 'Manor', aliases: ['Manor Food'], keys: ['manor', 'manor food'] },
  { brand: 'Ahorramas', aliases: ['Ahorramas'], keys: ['ahorramas'] },
  { brand: 'Bonpreu', aliases: ['Bonpreu', 'Esclat'], keys: ['bonpreu', 'esclat'] },
  { brand: 'Caprabo', aliases: ['Caprabo'], keys: ['caprabo'] },
  { brand: 'HiperDino', aliases: ['HiperDino'], keys: ['hiperdino'] },
  { brand: 'Gadis', aliases: ['Gadis'], keys: ['gadis'] },
  { brand: 'Froiz', aliases: ['Froiz'], keys: ['froiz'] },
  { brand: 'BM Supermercados', aliases: ['BM'], keys: ['bm supermercados'] },
  { brand: 'Masymas', aliases: ['Masymas'], keys: ['masymas'] },
  { brand: 'Continente', aliases: ['Continente'], keys: ['continente'] },
  { brand: 'Pingo Doce', aliases: ['Pingo Doce'], keys: ['pingo doce'] },
  { brand: 'Minipreço', aliases: ['Minipreco'], keys: ['minipreco', 'minipreço'] },
  { brand: 'Pam Panorama', aliases: ['Pam'], keys: ['pam', 'pam panorama'] },
  { brand: 'Bennet', aliases: ['Bennet'], keys: ['bennet'] },
  { brand: 'Tigros', aliases: ['Tigros'], keys: ['tigros'] },
  { brand: 'Iper', aliases: ['Iper La grande i'], keys: ['iper'] },
  { brand: 'Crai', aliases: ['Crai'], keys: ['crai'] },
  { brand: 'Famila', aliases: ['Famila'], keys: ['famila'] },
  { brand: 'MD', aliases: ['MD Supermercati'], keys: ['md', 'md spa'] },
  { brand: 'Todis', aliases: ['Todis'], keys: ['todis'] },
  { brand: 'Plus', aliases: ['PLUS Supermarkt'], keys: ['plus', 'plus supermarkt'] },
  { brand: 'Dirk', aliases: ['Dirk van den Broek'], keys: ['dirk', 'dirk van den broek'] },
  { brand: 'Hoogvliet', aliases: ['Hoogvliet'], keys: ['hoogvliet'] },
  { brand: 'Vomar', aliases: ['Vomar'], keys: ['vomar'] },
  { brand: 'Ekoplaza', aliases: ['Ekoplaza'], keys: ['ekoplaza'] },
  { brand: 'Dekamarkt', aliases: ['Dekamarkt'], keys: ['dekamarkt'] },
  { brand: 'Kruidvat', aliases: ['Kruidvat'], keys: ['kruidvat'] },
  { brand: 'HEMA', aliases: ['HEMA NL'], keys: ['hema nl'] },
  { brand: 'OKay', aliases: ['OKay Colruyt'], keys: ['okay'] },
  { brand: 'Biedronka', aliases: ['Biedronka'], keys: ['biedronka'] },
  { brand: 'Żabka', aliases: ['Zabka'], keys: ['zabka', 'żabka'] },
  { brand: 'Dino', aliases: ['Dino Polska'], keys: ['dino'] },
  { brand: 'Lewiatan', aliases: ['Lewiatan'], keys: ['lewiatan'] },
  { brand: 'Stokrotka', aliases: ['Stokrotka'], keys: ['stokrotka'] },
  { brand: 'Willys', aliases: ['Willys'], keys: ['willys'] },
  { brand: 'Hemköp', aliases: ['Hemkop'], keys: ['hemkop', 'hemköp'] },
  { brand: 'City Gross', aliases: ['City Gross'], keys: ['city gross'] },
  { brand: 'Coop Sverige', aliases: ['Coop SE'], keys: ['coop sverige'] },
  { brand: 'REMA 1000', aliases: ['Rema 1000'], keys: ['rema 1000', 'rema-1000'] },
  { brand: 'KIWI Norway', aliases: ['Kiwi'], keys: ['kiwi norway'] },
  { brand: 'Meny', aliases: ['Meny'], keys: ['meny'] },
  { brand: 'S-Market', aliases: ['S-Market', 'Prisma'], keys: ['s-market', 'prisma'] },
  { brand: 'K-Market', aliases: ['K-Market', 'K-Citymarket'], keys: ['k-market', 'k-citymarket'] },
  { brand: 'Føtex', aliases: ['Fotex', 'Bilka'], keys: ['fotex', 'føtex', 'bilka'] },
  { brand: 'Albert CZ', aliases: ['Albert'], keys: ['albert cz'] },
  { brand: 'Countdown', aliases: ['Countdown', 'Woolworths NZ'], keys: ['countdown'] },
  { brand: 'New World', aliases: ['New World'], keys: ['new world'] },
  { brand: "PAK'nSAVE", aliases: ['PaknSave'], keys: ["pak'nsave", 'paknsave'] },
  { brand: 'IGA', aliases: ['IGA'], keys: ['iga'] },
  { brand: 'Harris Farm', aliases: ['Harris Farm Markets'], keys: ['harris farm', 'harris farm markets'] },
  { brand: 'Farm Boy', aliases: ['Farm Boy'], keys: ['farm boy'] },
  { brand: 'Longo\'s', aliases: ["Longo's"], keys: ["longo's", 'longos'] },
  { brand: 'Save-On-Foods', aliases: ['Save-On-Foods'], keys: ['save-on-foods'] },
  { brand: 'FreshCo', aliases: ['FreshCo'], keys: ['freshco'] },
  { brand: 'Food Basics', aliases: ['Food Basics'], keys: ['food basics'] },
  { brand: 'Shoppers Drug Mart', aliases: ['Shoppers Drug Mart'], keys: ['shoppers drug mart'] },
  { brand: 'Giant Tiger', aliases: ['Giant Tiger'], keys: ['giant tiger'] },
  { brand: 'Pick n Pay', aliases: ['Pick n Pay'], keys: ['pick n pay'] },
  { brand: 'Checkers', aliases: ['Checkers'], keys: ['checkers'] },
  { brand: 'FairPrice', aliases: ['NTUC FairPrice'], keys: ['fairprice', 'ntuc fairprice'] },
  { brand: 'Cold Storage', aliases: ['Cold Storage'], keys: ['cold storage'] },
  { brand: 'Sheng Siong', aliases: ['Sheng Siong'], keys: ['sheng siong'] },
  { brand: '百佳超市', aliases: ['PARKnSHOP'], keys: ['parknshop', '百佳超市'] },
  { brand: '惠康超市', aliases: ['Wellcome'], keys: ['wellcome', '惠康超市'] },
  { brand: 'Seiyu', aliases: ['西友', 'Seiyu'], keys: ['seiyu', '西友'] },
  { brand: 'Ito-Yokado', aliases: ['伊藤洋华堂', 'Ito-Yokado'], keys: ['ito-yokado', '伊藤洋华堂'] },
  { brand: 'Seijo Ishii', aliases: ['成城石井', 'Seijo Ishii'], keys: ['seijo ishii', '成城石井'] },
  { brand: 'Kaldi', aliases: ['Kaldi Coffee Farm'], keys: ['kaldi'] },
  { brand: 'Gyomu Super', aliases: ['业务超市', 'Gyomu Super'], keys: ['gyomu super'] },
  { brand: 'Lotte Mart', aliases: ['乐天玛特', 'Lotte Mart'], keys: ['lotte mart'] },
  { brand: 'Homeplus', aliases: ['Homeplus'], keys: ['homeplus'] },
  { brand: 'CU', aliases: ['CU便利店'], keys: ['cu'] },
  { brand: 'GS25', aliases: ['GS25便利店'], keys: ['gs25'] },
  {
    brand: 'Smart & Final',
    aliases: ['Smart & Final', 'First Street'],
    keys: ['smart & final', 'smart & final stores', 'smart & final stores llc', 'first street', 'sun harvest'],
  },
  {
    brand: 'Amazon Fresh',
    aliases: ['Amazon Fresh', 'Aplenty', 'Happy Belly'],
    keys: ['amazon fresh', 'amazon.com', 'amazon.com services', 'aplenty', 'happy belly', 'wickedly prime', 'solimo'],
  },
  {
    brand: 'WinCo Foods',
    aliases: ['WinCo'],
    keys: ['winco', 'winco foods', 'winco foods, llc'],
  },
  {
    brand: 'Stater Bros',
    aliases: ['Stater Bros. Markets'],
    keys: ['stater bros', 'stater bros.', 'stater bros. markets', 'full circle market stater'],
  },
  {
    brand: "Raley's",
    aliases: ["Raley's", 'Nob Hill Foods'],
    keys: ["raley's", 'raleys', 'nob hill foods', 'bel air markets'],
  },
  {
    brand: 'Ingles Markets',
    aliases: ['Ingles', 'Laura Lynn'],
    keys: ['ingles', 'ingles markets', 'ingles markets, inc.', 'laura lynn'],
  },
  {
    brand: 'Food City',
    aliases: ['Food City', 'Food Club'],
    keys: ['food city', 'k-va-t food stores', 'k-va-t food stores, inc.'],
  },
  {
    brand: "Brookshire's",
    aliases: ["Brookshire's"],
    keys: ["brookshire's", 'brookshire grocery', 'brookshire grocery company', 'super 1 foods'],
  },
  {
    brand: 'Tops Markets',
    aliases: ['Tops Friendly Markets'],
    keys: ['tops', 'tops markets', 'tops markets, llc', 'tops friendly markets'],
  },
  {
    brand: 'Price Chopper',
    aliases: ['Price Chopper', 'Market 32'],
    keys: ['price chopper', 'price chopper supermarkets', 'golub corporation', 'market 32', 'pics by price chopper'],
  },
  {
    brand: 'Big Y',
    aliases: ['Big Y World Class Market'],
    keys: ['big y', 'big y foods', 'big y foods, inc.'],
  },
  {
    brand: 'Fresh Thyme',
    aliases: ['Fresh Thyme Market'],
    keys: ['fresh thyme', 'fresh thyme farmers market', 'fresh thyme market'],
  },
  {
    brand: 'The Fresh Market',
    aliases: ['The Fresh Market'],
    keys: ['the fresh market', 'the fresh market, inc.'],
  },
  {
    brand: 'Natural Grocers',
    aliases: ['Natural Grocers'],
    keys: ['natural grocers', 'vitamin cottage natural food markets'],
  },
  {
    brand: 'Save-A-Lot',
    aliases: ['Save A Lot'],
    keys: ['save-a-lot', 'save a lot', 'moran foods', 'moran foods, llc', 'save-a-lot food stores'],
  },
  {
    brand: 'Piggly Wiggly',
    aliases: ['Piggly Wiggly'],
    keys: ['piggly wiggly', 'piggly wiggly, llc'],
  },
  {
    brand: 'Fareway',
    aliases: ['Fareway Meat & Grocery'],
    keys: ['fareway', 'fareway stores', 'fareway stores, inc.'],
  },
  {
    brand: 'Grocery Outlet',
    aliases: ['Grocery Outlet'],
    keys: ['grocery outlet', 'grocery outlet inc.'],
  },
  {
    brand: 'Lowes Foods',
    aliases: ['Lowes Foods'],
    keys: ['lowes foods', 'lowes food stores', 'lowes food stores, inc.'],
  },
  {
    brand: 'Rouses Markets',
    aliases: ['Rouses'],
    keys: ['rouses', 'rouses markets', 'rouse enterprises'],
  },
  {
    brand: "Heinen's",
    aliases: ["Heinen's Grocery Store"],
    keys: ["heinen's", 'heinens', "heinen's, inc."],
  },
  {
    brand: 'Dierbergs',
    aliases: ['Dierbergs Markets'],
    keys: ['dierbergs', 'dierbergs markets', 'dierbergs markets, inc.'],
  },
  {
    brand: 'Market Basket',
    aliases: ['Market Basket'],
    keys: ['market basket', 'demoulas super markets'],
  },
  {
    brand: 'Woodman\'s',
    aliases: ["Woodman's Markets"],
    keys: ["woodman's", "woodman's food market"],
  },
  {
    brand: 'Cub Foods',
    aliases: ['Cub Foods'],
    keys: ['cub foods', 'essential everyday'],
  },
  {
    brand: 'Bashas\'',
    aliases: ["Bashas'", 'AJ\'s Fine Foods'],
    keys: ["bashas'", 'bashas', "bashas' inc."],
  },
  {
    brand: 'Erewhon',
    aliases: ['Erewhon Market'],
    keys: ['erewhon', 'erewhon market'],
  },
  {
    brand: 'Bristol Farms',
    aliases: ['Bristol Farms'],
    keys: ['bristol farms', 'lazy acres'],
  },
  {
    brand: 'New Seasons Market',
    aliases: ['New Seasons'],
    keys: ['new seasons', 'new seasons market'],
  },
  {
    brand: 'PCC Community Markets',
    aliases: ['PCC'],
    keys: ['pcc', 'pcc community markets', 'pcc natural markets'],
  },
  {
    brand: 'Harmons',
    aliases: ['Harmons Grocery'],
    keys: ['harmons', 'harmons grocery', 'harmons city'],
  },
  {
    brand: 'Nugget Markets',
    aliases: ['Nugget Market'],
    keys: ['nugget market', 'nugget markets'],
  },
  {
    brand: 'Lunds & Byerlys',
    aliases: ['Lunds & Byerlys'],
    keys: ['lunds & byerlys', 'lund food holdings'],
  },
  {
    brand: 'H Mart',
    aliases: ['H Mart', 'Hanahreum'],
    keys: ['h mart', 'hmart', 'hanahreum'],
  },
  {
    brand: 'CVS',
    aliases: ['CVS', 'Gold Emblem', 'CVS Pharmacy'],
    keys: [
      'cvs',
      'cvs pharmacy',
      'cvs pharmacy, inc.',
      'cvs health',
      'gold emblem',
      'gold emblem abound',
      'big chill cvs',
    ],
  },
  {
    brand: 'Walgreens',
    aliases: ['Walgreens', 'Nice!'],
    keys: ['walgreens', 'walgreen', 'walgreen co.', 'walgreen co', 'nice!', 'delish'],
  },
  {
    brand: 'Rite Aid',
    aliases: ['Rite Aid', 'Big Win'],
    keys: ['rite aid', 'rite aid corporation', 'big win'],
  },
  {
    brand: 'Dollar General',
    aliases: ['Dollar General', 'Clover Valley'],
    keys: [
      'dollar general',
      'dollar general corporation',
      'dolgencorp',
      'dolgencorp, llc',
      'clover valley',
      'sweet smiles',
    ],
  },
  {
    brand: 'Family Dollar',
    aliases: ['Family Dollar', 'Chestnut Hill'],
    keys: ['family dollar', 'family dollar stores', 'family dollar services', 'chestnut hill'],
  },
  {
    brand: 'Dollar Tree',
    aliases: ['Dollar Tree'],
    keys: ['dollar tree', 'dollar tree stores', 'greenbrier international'],
  },
  {
    brand: 'Big Lots',
    aliases: ['Big Lots', 'Fresh Finds'],
    keys: ['big lots', 'big lots stores', 'fresh finds'],
  },
  {
    brand: 'Wawa',
    aliases: ['Wawa'],
    keys: ['wawa', 'wawa, inc.'],
  },
  {
    brand: 'Sheetz',
    aliases: ['Sheetz'],
    keys: ['sheetz', 'sheetz, inc.'],
  },
  {
    brand: 'Circle K',
    aliases: ['Circle K'],
    keys: ['circle k', 'circle k stores'],
  },
  {
    brand: "Casey's",
    aliases: ["Casey's General Store"],
    keys: ["casey's", 'caseys', "casey's general stores"],
  },
  {
    brand: 'Kwik Trip',
    aliases: ['Kwik Trip', 'Kwik Star'],
    keys: ['kwik trip', 'kwik trip, inc.', 'kwik star'],
  },
  {
    brand: 'QuikTrip',
    aliases: ['QuikTrip', 'QT'],
    keys: ['quiktrip', 'quiktrip corporation'],
  },
  {
    brand: "Buc-ee's",
    aliases: ["Buc-ee's"],
    keys: ["buc-ee's", 'bucees'],
  },
  {
    brand: 'Cumberland Farms',
    aliases: ['Cumberland Farms'],
    keys: ['cumberland farms', 'cumberland farms, inc.'],
  },

  // ================= 欧洲、英国、澳洲、加拿大商超/药妆/折扣店 =================
  {
    brand: 'Lidl',
    aliases: ['Lidl', 'Preferred Selection'],
    keys: [
      'lidl',
      'lidl us',
      'lidl us, llc',
      'lidl stiftung',
      'preferred selection',
      'milbona',
      'solevita',
      'favorina',
      'crownfield',
      'alesto',
      'snack day',
      'gelatelli',
      'chef select',
      'combino',
      'italiamo',
      'deluxe lidl',
      'vemondo',
    ],
  },
  {
    brand: 'Tesco',
    aliases: ['Tesco'],
    keys: ['tesco', 'tesco finest', 'tesco everyday value', 'stockwell & co', 'wicked kitchen'],
  },
  {
    brand: "Sainsbury's",
    aliases: ["Sainsbury's"],
    keys: ["sainsbury's", 'sainsburys', 'by sainsburys', 'taste the difference', 'so organic'],
  },
  {
    brand: 'Asda',
    aliases: ['Asda'],
    keys: ['asda', 'asda extra special', 'just essentials by asda'],
  },
  {
    brand: 'Morrisons',
    aliases: ['Morrisons'],
    keys: ['morrisons', 'morrisons the best', 'morrisons savers'],
  },
  {
    brand: 'Co-op UK',
    aliases: ['Co-op'],
    keys: ['co-op', 'co-op food', 'co-operative'],
  },
  {
    brand: 'Iceland',
    aliases: ['Iceland'],
    keys: ['iceland', 'iceland foods'],
  },
  {
    brand: 'Boots',
    aliases: ['Boots'],
    keys: ['boots', 'boots uk'],
  },
  {
    brand: 'Holland & Barrett',
    aliases: ['Holland & Barrett'],
    keys: ['holland & barrett', 'holland and barrett'],
  },
  {
    brand: 'Greggs',
    aliases: ['Greggs'],
    keys: ['greggs'],
  },
  {
    brand: 'E.Leclerc',
    aliases: ['E.Leclerc', 'Marque Repère'],
    keys: [
      'e.leclerc',
      'e leclerc',
      'leclerc',
      'marque repere',
      'marque repère',
      'nos regions ont du talent',
      'nos régions ont du talent',
      'eco+',
      'bio village',
      'delisse',
      'délisse',
      'tablier blanc',
      'turini',
      'jardin bio leclerc',
    ],
  },
  {
    brand: 'Intermarché',
    aliases: ['Intermarché', 'Chabrior', 'Pâturages'],
    keys: [
      'intermarche',
      'intermarché',
      'chabrior',
      'paturages',
      'pâturages',
      'monique ranou',
      "bouton d'or",
      'bouton d or',
      'itineraire des saveurs',
      'itinéraire des saveurs',
      'paquito',
      'saint eloi',
      'saint éloi',
      'fiorini',
      'ivoria',
      'top budget',
    ],
  },
  {
    brand: 'Système U',
    aliases: ['Système U', 'Super U', 'U'],
    keys: ['systeme u', 'système u', 'super u', 'hyper u', 'u', 'u bio', 'u saveurs', 'u matins'],
  },
  {
    brand: 'Casino',
    aliases: ['Casino', 'Monoprix', 'Franprix'],
    keys: ['casino', 'casino bio', 'casino delices', 'monoprix', 'monoprix gourmet', 'franprix', 'leader price'],
  },
  {
    brand: 'Picard',
    aliases: ['Picard'],
    keys: ['picard', 'picard surgeles', 'picard surgelés'],
  },
  {
    brand: 'Biocoop',
    aliases: ['Biocoop'],
    keys: ['biocoop', 'naturalia'],
  },
  {
    brand: 'REWE',
    aliases: ['REWE', 'ja!'],
    keys: ['rewe', 'rewe bio', 'rewe beste wahl', 'rewe feine welt', 'ja!', 'wilhelm brandenburg'],
  },
  {
    brand: 'Edeka',
    aliases: ['Edeka', 'Gut & Günstig'],
    keys: ['edeka', 'edeka bio', 'gut & gunstig', 'gut & günstig', 'gut und gunstig'],
  },
  {
    brand: 'Kaufland',
    aliases: ['Kaufland', 'K-Classic'],
    keys: ['kaufland', 'k-classic', 'k-bio', 'k-favourites', 'k-take it veggie'],
  },
  {
    brand: 'Penny',
    aliases: ['Penny'],
    keys: ['penny', 'penny markt', 'san fabio', 'food for future'],
  },
  {
    brand: 'Netto',
    aliases: ['Netto Marken-Discount'],
    keys: ['netto', 'netto marken-discount', 'bio bio'],
  },
  {
    brand: 'dm',
    aliases: ['dm', 'dmBio'],
    keys: ['dm', 'dm-drogerie markt', 'dmbio', 'dm bio', 'mivolis', 'sportness'],
  },
  {
    brand: 'Rossmann',
    aliases: ['Rossmann', 'enerBiO'],
    keys: ['rossmann', 'enerbio', 'genuss plus'],
  },
  {
    brand: 'Alnatura',
    aliases: ['Alnatura'],
    keys: ['alnatura', 'alnatura produktions'],
  },
  {
    brand: 'Migros',
    aliases: ['Migros', 'M-Classic', 'M-Budget'],
    keys: ['migros', 'm-classic', 'm-budget', 'migros bio', 'migros selection', 'léger migros', 'frey migros'],
  },
  {
    brand: 'Coop',
    aliases: ['Coop Switzerland', 'Naturaplan'],
    keys: ['coop', 'coop naturaplan', 'naturaplan', 'prix garantie', 'coop qualite & prix', 'coop fine food'],
  },
  {
    brand: 'Denner',
    aliases: ['Denner'],
    keys: ['denner'],
  },
  {
    brand: 'Mercadona',
    aliases: ['Mercadona', 'Hacendado'],
    keys: ['mercadona', 'hacendado', 'bosque verde'],
  },
  {
    brand: 'Dia',
    aliases: ['Dia'],
    keys: ['dia', 'dia%', 'bontea', 'al punto dia'],
  },
  {
    brand: 'Eroski',
    aliases: ['Eroski'],
    keys: ['eroski', 'eroski basic', 'eroski seleqtia', 'eroski sannia'],
  },
  {
    brand: 'El Corte Inglés',
    aliases: ['El Corte Inglés'],
    keys: ['el corte ingles', 'el corte inglés', 'hipercor', 'special line'],
  },
  {
    brand: 'Alcampo',
    aliases: ['Alcampo'],
    keys: ['alcampo', 'auchan alcampo'],
  },
  {
    brand: 'Consum',
    aliases: ['Consum'],
    keys: ['consum'],
  },
  {
    brand: 'Esselunga',
    aliases: ['Esselunga'],
    keys: ['esselunga', 'esselunga top', 'esselunga bio', 'smart esselunga'],
  },
  {
    brand: 'Conad',
    aliases: ['Conad'],
    keys: ['conad', 'sapori & dintorni', 'verso natura', 'piacersi conad'],
  },
  {
    brand: 'Coop Italia',
    aliases: ['Coop Italia'],
    keys: ['coop italia', 'fior fiore coop', 'vivi verde coop', 'bene.si coop'],
  },
  {
    brand: 'Eurospin',
    aliases: ['Eurospin'],
    keys: ['eurospin', 'tre mulini', 'land eurospin', 'amo essere'],
  },
  {
    brand: 'Albert Heijn',
    aliases: ['Albert Heijn', 'AH'],
    keys: ['albert heijn', 'ah', 'ah basic', 'ah excellent', 'ah biologisch', 'ah terra'],
  },
  {
    brand: 'Jumbo',
    aliases: ['Jumbo'],
    keys: ['jumbo', 'jumbo supermarkten'],
  },
  {
    brand: 'Delhaize',
    aliases: ['Delhaize'],
    keys: ['delhaize', '365 delhaize', 'taste of inspirations delhaize'],
  },
  {
    brand: 'Colruyt',
    aliases: ['Colruyt', 'Boni'],
    keys: ['colruyt', 'boni', 'boni selection', 'everyday colruyt'],
  },
  {
    brand: 'ICA',
    aliases: ['ICA'],
    keys: ['ica', 'ica basic', 'ica selection', 'ica i love eco'],
  },
  {
    brand: 'Woolworths',
    aliases: ['Woolworths'],
    keys: ['woolworths', 'macro wholefoods market', 'woolworths essentials'],
  },
  {
    brand: 'Coles',
    aliases: ['Coles'],
    keys: ['coles', 'coles finest', 'coles nature kitchen'],
  },
  {
    brand: 'Loblaws',
    aliases: ['Loblaws', "President's Choice", 'No Name'],
    keys: ['loblaws', 'loblaw', 'loblaw companies', "president's choice", 'presidents choice', 'no name', 'pc organics', 'no frills'],
  },
  {
    brand: 'Sobeys',
    aliases: ['Sobeys', 'Compliments'],
    keys: ['sobeys', 'compliments', 'panache'],
  },
  {
    brand: 'Metro Canada',
    aliases: ['Metro', 'Irresistibles'],
    keys: ['metro inc', 'irresistibles', 'selection metro'],
  },
  {
    brand: 'Emart',
    aliases: ['Emart', 'No Brand', 'Peacock'],
    keys: ['emart', 'e-mart', 'no brand', 'peacock emart'],
  },

  // ================= 欧美日韩连锁餐饮（USDA FNDDS / Branded 真实菜单） =================
  { brand: "Wendy's", aliases: ["Wendy's"], keys: ["wendy's", 'wendys'] },
  { brand: 'Chipotle', aliases: ['Chipotle'], keys: ['chipotle', 'chipotle mexican grill'] },
  { brand: 'Panera Bread', aliases: ['Panera'], keys: ['panera', 'panera bread'] },
  { brand: 'Chick-fil-A', aliases: ['Chick-fil-A'], keys: ['chick-fil-a', 'chick fil a'] },
  { brand: 'Five Guys', aliases: ['Five Guys'], keys: ['five guys'] },
  { brand: 'In-N-Out', aliases: ['In-N-Out Burger'], keys: ['in-n-out', 'in-n-out burger'] },
  { brand: "Arby's", aliases: ["Arby's"], keys: ["arby's", 'arbys'] },
  { brand: 'Sonic Drive-In', aliases: ['Sonic'], keys: ['sonic', 'sonic drive-in'] },
  { brand: 'Jack in the Box', aliases: ['Jack in the Box'], keys: ['jack in the box'] },
  { brand: "Carl's Jr.", aliases: ["Carl's Jr.", "Hardee's"], keys: ["carl's jr", "carl's jr.", "hardee's", 'hardees'] },
  { brand: 'Whataburger', aliases: ['Whataburger'], keys: ['whataburger'] },
  { brand: "Culver's", aliases: ["Culver's"], keys: ["culver's", 'culvers'] },
  { brand: "Jimmy John's", aliases: ["Jimmy John's"], keys: ["jimmy john's", 'jimmy johns'] },
  { brand: "Jersey Mike's", aliases: ["Jersey Mike's"], keys: ["jersey mike's", 'jersey mikes'] },
  { brand: 'Firehouse Subs', aliases: ['Firehouse Subs'], keys: ['firehouse subs'] },
  { brand: 'Panda Express', aliases: ['Panda Express'], keys: ['panda express'] },
  { brand: 'Olive Garden', aliases: ['Olive Garden'], keys: ['olive garden'] },
  { brand: "Applebee's", aliases: ["Applebee's"], keys: ["applebee's", 'applebees'] },
  { brand: "Chili's", aliases: ["Chili's"], keys: ["chili's", 'chilis'] },
  { brand: "Denny's", aliases: ["Denny's"], keys: ["denny's", 'dennys'] },
  { brand: 'IHOP', aliases: ['IHOP'], keys: ['ihop'] },
  { brand: 'Cracker Barrel', aliases: ['Cracker Barrel'], keys: ['cracker barrel'] },
  { brand: 'Red Lobster', aliases: ['Red Lobster'], keys: ['red lobster'] },
  { brand: 'Outback Steakhouse', aliases: ['Outback'], keys: ['outback steakhouse'] },
  { brand: 'Texas Roadhouse', aliases: ['Texas Roadhouse'], keys: ['texas roadhouse'] },
  { brand: 'Buffalo Wild Wings', aliases: ['Buffalo Wild Wings'], keys: ['buffalo wild wings'] },
  { brand: 'Wingstop', aliases: ['Wingstop'], keys: ['wingstop'] },
  { brand: 'Little Caesars', aliases: ['Little Caesars'], keys: ['little caesars'] },
  { brand: 'Krispy Kreme', aliases: ['Krispy Kreme'], keys: ['krispy kreme', 'krispy kreme doughnuts'] },
  { brand: 'Baskin-Robbins', aliases: ['Baskin-Robbins'], keys: ['baskin-robbins', 'baskin robbins'] },
  { brand: 'Cold Stone', aliases: ['Cold Stone Creamery'], keys: ['cold stone', 'cold stone creamery'] },
  { brand: 'Cinnabon', aliases: ['Cinnabon'], keys: ['cinnabon'] },
  { brand: "Auntie Anne's", aliases: ["Auntie Anne's"], keys: ["auntie anne's", 'auntie annes'] },
  { brand: 'Caribou Coffee', aliases: ['Caribou Coffee'], keys: ['caribou coffee'] },
  { brand: 'Blue Bottle', aliases: ['Blue Bottle Coffee'], keys: ['blue bottle', 'blue bottle coffee'] },
  { brand: 'Dutch Bros', aliases: ['Dutch Bros Coffee'], keys: ['dutch bros'] },
  { brand: 'Boston Market', aliases: ['Boston Market'], keys: ['boston market'] },
  { brand: 'White Castle', aliases: ['White Castle'], keys: ['white castle'] },
  { brand: 'El Pollo Loco', aliases: ['El Pollo Loco'], keys: ['el pollo loco'] },
  { brand: 'Qdoba', aliases: ['Qdoba'], keys: ['qdoba'] },
  { brand: 'Sweetgreen', aliases: ['Sweetgreen'], keys: ['sweetgreen'] },
  { brand: "Nando's", aliases: ["Nando's"], keys: ["nando's", 'nandos'] },
  { brand: 'P.F. Chang\'s', aliases: ["P.F. Chang's"], keys: ["p.f. chang's", 'pf changs'] },
  { brand: 'California Pizza Kitchen', aliases: ['CPK'], keys: ['california pizza kitchen'] },
  { brand: 'Marie Callender\'s', aliases: ["Marie Callender's"], keys: ["marie callender's", 'marie callenders'] },
  { brand: 'TGI Fridays', aliases: ['TGI Fridays'], keys: ['tgi fridays', "t.g.i. friday's"] },
  { brand: 'The Cheesecake Factory', aliases: ['Cheesecake Factory'], keys: ['cheesecake factory', 'the cheesecake factory'] },
];

const STORE_KEY_LOOKUP = new Map<string, CanonicalEntityResult>();
for (const spec of STORE_SPECS) {
  const result: CanonicalEntityResult = {
    brand: spec.brand,
    kind: 'store',
    aliases: spec.aliases,
  };
  STORE_KEY_LOOKUP.set(spec.brand.toLowerCase(), result);
  for (const k of spec.keys) {
    STORE_KEY_LOOKUP.set(k.toLowerCase(), result);
  }
}

/** 导出所有已知实体门店规范中文/英文名（同步至 src/data/foodDatabase.ts 的 PHYSICAL_STORE_BRANDS） */
export const ALL_KNOWN_STORE_NAMES: readonly string[] = STORE_SPECS.map((s) => s.brand);

/**
 * 知名包装食品品牌 -> 公认中文译名表（无公认中文名的冷门海外品牌保留官方规范英文原名）。
 */
export const OFFICIAL_CN_BRAND_MAP: Record<string, string> = {
  nestle: '雀巢',
  'nestlé': '雀巢',
  'nestle usa': '雀巢',
  'nestle usa inc.': '雀巢',
  'nestle waters': '雀巢',
  danone: '达能',
  dannon: '达能',
  'danone us': '达能',
  'danone us, llc': '达能',
  kraft: '卡夫',
  'kraft heinz': '卡夫',
  'kraft heinz foods company': '卡夫',
  heinz: '亨氏',
  'h.j. heinz': '亨氏',
  'kellogg': '家乐氏',
  "kellogg's": '家乐氏',
  kelloggs: '家乐氏',
  'kellogg company': '家乐氏',
  'general mills': '通用磨坊',
  quaker: '桂格',
  'quaker oats': '桂格',
  'the quaker oats company': '桂格',
  pepsi: '百事',
  pepsico: '百事',
  'pepsi-cola': '百事',
  'coca-cola': '可口可乐',
  'the coca-cola company': '可口可乐',
  coke: '可口可乐',
  sprite: '雪碧',
  fanta: '芬达',
  '7up': '七喜',
  '7 up': '七喜',
  schweppes: '怡泉',
  'dr pepper': '胡椒博士',
  'mountain dew': '激浪',
  'mtn dew': '激浪',
  bimbo: '宾堡',
  'bimbo bakeries': '宾堡',
  'bimbo bakeries usa': '宾堡',
  "lay's": '乐事',
  lays: '乐事',
  'frito-lay': '乐事',
  doritos: '多力多滋',
  cheetos: '奇多',
  pringles: '品客',
  oreo: '奥利奥',
  ritz: '乐之',
  'chips ahoy': '趣多多',
  "chips ahoy!": '趣多多',
  mondelez: '亿滋',
  nabisco: '纳贝斯克',
  hershey: '好时',
  "hershey's": '好时',
  'the hershey company': '好时',
  lindt: '瑞士莲',
  'lindt & sprungli': '瑞士莲',
  ferrero: '费列罗',
  'ferrero rocher': '费列罗',
  nutella: '能多益',
  kinder: '健达',
  godiva: '歌帝梵',
  milka: '妙卡',
  cadbury: '吉百利',
  toblerone: '瑞士三角',
  'ritter sport': '瑞特斯波德',
  loacker: '莱家',
  mars: '玛氏',
  snickers: '士力架',
  twix: '特趣',
  skittles: '彩虹糖',
  "m&m's": 'M豆',
  mms: 'M豆',
  dove: '德芙',
  haribo: '哈瑞宝',
  chobani: '乔巴尼',
  yoplait: '优诺',
  fage: '发歌',
  oatly: '噢麦力',
  kikkoman: '龟甲万',
  barilla: '百味来',
  campbell: '金宝汤',
  "campbell's": '金宝汤',
  campbells: '金宝汤',
  'del monte': '地扪',
  dole: '都乐',
  skippy: '四季宝',
  jif: '杰夫',
  "smucker's": '斯味可',
  smuckers: '斯味可',
  tabasco: '塔巴斯科',
  kewpie: '丘比',
  nissin: '日清',
  nongshim: '农心',
  samyang: '三养',
  bibigo: '必品阁',
  ottogi: '不倒翁',
  meiji: '明治',
  morinaga: '森永',
  glico: '格力高',
  calbee: '卡乐比',
  lotte: '乐天',
  'ito en': '伊藤园',
  suntory: '三得利',
  kirin: '麒麟',
  asahi: '朝日',
  yakult: '养乐多',
  'haagen-dazs': '哈根达斯',
  'häagen-dazs': '哈根达斯',
  "ben & jerry's": '班杰瑞',
  magnum: '梦龙',
  lipton: '立顿',
  twinings: '川宁',
  lavazza: '拉瓦萨',
  illy: '意利',
  'red bull': '红牛',
  monster: '魔爪',
  'monster energy': '魔爪',
  gatorade: '佳得乐',
  perrier: '巴黎水',
  evian: '依云',
  'san pellegrino': '圣培露',
  sanpellegrino: '圣培露',
  voss: '芙丝',
  kerrygold: '金凯利',
  president: '总统',
  'président': '总统',
  anchor: '安佳',
  philadelphia: '菲力',
  babybel: '贝勒',
  boursin: '宝桑',
  spam: '世棒',
  hormel: '荷美尔',
  tyson: '泰森',
  'oscar mayer': '奥斯卡梅耶',
  'beyond meat': '别样肉客',
  'impossible foods': '不可思议食品',
  "mcvitie's": '麦维他',
  mcvities: '麦维他',
  ovaltine: '阿华田',
  milo: '美禄',
  'blue diamond': '蓝钻',
  'blue diamond almonds': '蓝钻',
  'blue diamond growers': '蓝钻',
  planters: '绅士',
  wonderful: '万多福',
  'sun-maid': '阳光少女',
  'ocean spray': '优鲜沛',
  tropicana: '纯果乐',
  'minute maid': '美汁源',
  swanson: '史云生',
  mccormick: '味好美',
  'lee kum kee': '李锦记',
  ajinomoto: '味之素',
  'pepperidge farm': '琣伯莉',
  'nature valley': '天然谷',
  'betty crocker': '贝蒂妙厨',
  pillsbury: '品食乐',
  'old el paso': '艾帕索',
  heineken: '喜力',
  budweiser: '百威',
  corona: '科罗娜',
  hoegaarden: '福佳白',
  tsingtao: '青岛啤酒',
  'master kong': '康师傅',
  'uni-president': '统一',
  'want want': '旺旺',
  wahaha: '娃哈哈',
  yili: '伊利',
  mengniu: '蒙牛',
  bright: '光明',
  'bright dairy': '光明',
  junlebao: '君乐宝',
  vitasoy: '维他',
  vita: '维他',
  'nongfu spring': '农夫山泉',
  'genki forest': '元气森林',
  weilong: '卫龙',
  haday: '海天',
  'haitian': '海天',
  haidilao: '海底捞',
  'three squirrels': '三只松鼠',
  bestore: '良品铺子',
  'be & cheery': '百草味',
  orion: '好丽友',
  daliyuan: '达利园',
  panpan: '盼盼',
  toly: '桃李',
  sanquan: '三全',
  sinian: '思念',
  anjoy: '安井',
  pocari: '宝矿力水特',
  'pocari sweat': '宝矿力水特',
  mizone: '脉动',
  eastroc: '东鹏',
  alpenliebe: '阿尔卑斯',
  'white rabbit': '大白兔',
  kjeldsens: '丹麦蓝罐',
  knoppers: '克诺珀斯',
  nabati: '丽芝士',
  richeese: '丽芝士',
  "yeo's": '杨协成',
  yeos: '杨协成',
  'wei-chuan': '味全',
  weichuan: '味全',
  'i-mei': '义美',
  imei: '义美',
  kuangchuan: '光泉',
  garden: '嘉顿',
  'tao ti': '道地',
  'parknshop': '百佳',
  'wellcome': '惠康',
  'weiwei': '维维',
  peko: '不二家',
  fujiya: '不二家',
};

/** 区域零售商超/便利店/烘焙/药妆/咖啡门店的 brandOwner 特征识别（严格排除普通食品制造工厂） */
const RETAIL_STORE_OWNER_RE =
  /\b(supermarkets?|super\s+markets?|grocery|grocers?|food\s+markets?|food\s+stores?|food\s+centers?|food\s+mart|supercenter|hypermarket|convenience\s+stores?|drug\s+stores?|pharmacies|pharmacy|department\s+stores?|general\s+stores?|farmers?\s+market|fresh\s+market|natural\s+market|community\s+markets?|country\s+market|corner\s+market|public\s+market|delicatessen|cafes?|coffee\s+house|coffee\s+roasters\s+cafe|restaurants?|pizzeria|taqueria|trattoria|bistro|bakery\s*&\s*cafe|bakehouse|donut\s+shop|bagel\s+shop|ice\s+cream\s+shop|gelateria|markets?\s+inc\.?|markets?\s+llc)\b/i;

/** 属于纯食品制造商而非线下零售门店的词（防止 "XYZ Foods Inc."、"ABC Dairy Farms" 被错判成门店） */
const MANUFACTURER_NOT_STORE_RE =
  /\b(manufacturing|manufacturers|packers?|packing|canning|bottling|distributing|distributors?|importers?|exports?|trading|brokers?|ingredients|commodities|processors?|processing|milling|mills|holdings\s+manufacturing|brands\s+inc|brands\s+llc|confections|confectionery|snack\s+foods|specialty\s+foods\s+group)\b/i;

/** 清理公司法务后缀，把官方英文品牌/门店名规整成自然显示名 */
export function cleanOfficialEntityDisplayName(raw: string): string {
  let s = raw
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[®™©]/g, '')
    .replace(
      /,?\s+\b(inc\.?|llc\.?|l\.l\.c\.?|ltd\.?|co\.?|corp\.?|corporation|company|limited|lp|l\.p\.|plc|gmbh|ag|s\.a\.?|s\.r\.l\.?|b\.v\.?|n\.v\.?|pty\.?|usa|u\.s\.a\.?|north\s+america|international|enterprises|holdings|group)\b\.?$/gi,
      ''
    )
    .replace(
      /,?\s+\b(inc\.?|llc\.?|l\.l\.c\.?|ltd\.?|co\.?|corp\.?|corporation|company|limited)\b\.?$/gi,
      ''
    )
    .replace(/[,.\-/\s]+$/, '')
    .trim();

  // 全大写英文转 Title Case（保留缩写如 H-E-B / CVS / KFC / M&S / BJ's / A&W）
  if (s.length >= 4 && /^[A-Z0-9\s&'.\-]+$/.test(s) && /[A-Z]{3}/.test(s)) {
    const keepUpper = new Set(['CVS', 'KFC', 'IHOP', 'H-E-B', 'HEB', 'M&S', 'BJS', 'IGA', 'PCC', 'SE', 'UK', 'US', 'USA', 'RXBAR', 'KIND', 'BBQ', 'REWE', 'ICA', 'AH', 'CU', 'GS25', 'DL']);
    s = s
      .split(' ')
      .map((w) => {
        if (keepUpper.has(w)) return w;
        if (/^[A-Z]&[A-Z]$/.test(w)) return w;
        if (w.length <= 2 && /^(OF|AND|THE|IN|ON|BY|DE|LA|LE|DU)$/i.test(w)) {
          return w.toLowerCase();
        }
        return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
      })
      .join(' ');
    // 首词首字母始终大写
    if (s.length > 0) s = s.charAt(0).toUpperCase() + s.slice(1);
  }
  return s;
}

function normalizeLookupKey(raw?: string | null): string {
  return (raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[®™©]/g, '')
    .replace(/\s+/g, ' ');
}

function stripCorpSuffixLower(lower: string): string {
  return lower
    .replace(
      /,?\s+\b(inc\.?|llc\.?|l\.l\.c\.?|ltd\.?|co\.?|corp\.?|corporation|company|limited|lp|plc|gmbh|ag|s\.a\.?|s\.r\.l\.?|usa|north\s+america)\b\.?$/gi,
      ''
    )
    .replace(/[,.\s]+$/, '')
    .trim();
}

function lookupStoreKey(raw?: string | null): CanonicalEntityResult | null {
  const k = normalizeLookupKey(raw);
  if (!k) return null;
  const direct = STORE_KEY_LOOKUP.get(k);
  if (direct) return direct;
  const stripped = stripCorpSuffixLower(k);
  if (stripped && stripped !== k) {
    const hit = STORE_KEY_LOOKUP.get(stripped);
    if (hit) return hit;
  }
  return null;
}

function lookupOfficialCnBrand(raw?: string | null): string | null {
  const k = normalizeLookupKey(raw);
  if (!k) return null;
  if (OFFICIAL_CN_BRAND_MAP[k]) return OFFICIAL_CN_BRAND_MAP[k];
  const stripped = stripCorpSuffixLower(k);
  if (stripped && OFFICIAL_CN_BRAND_MAP[stripped]) return OFFICIAL_CN_BRAND_MAP[stripped];
  return null;
}

/**
 * 权威实体归属解析器（供 USDA Branded Foods 与 Open Food Facts 共用）：
 * 1. 先拦截 B2B 批发供应链（返回 null）；
 * 2. 命中商超自有子品牌或母商超/连锁餐饮/药妆/折扣店 -> 统一归并母门店，kind = 'store'；
 * 3. 若 brandOwner 为明确区域超市/杂货店/药妆/连锁餐饮（且非纯制造商）-> 归入 kind = 'store'，保留官方规范名；
 * 4. 否则作为包装食品品牌（kind = 'brand'）：有公认中文译名用中文，无公认中文名保留官方规范英文名。
 */
export function resolveCanonicalEntity(
  brandOwner?: string | null,
  brandName?: string | null,
  storesTags?: readonly string[] | null
): CanonicalEntityResult | null {
  const rawOwner = (brandOwner ?? '').trim();
  const rawBrand = (brandName ?? '').trim();

  // 1. 排除 B2B 批发商
  if (
    (rawOwner && B2B_WHOLESALER_BLOCKLIST_RE.test(rawOwner)) ||
    (rawBrand && B2B_WHOLESALER_BLOCKLIST_RE.test(rawBrand))
  ) {
    return null;
  }

  // 2. 商超自有子品牌 / 已知实体门店归并（先查 brandName，再查 brandOwner，再查 storesTags）
  const brandStoreHit = lookupStoreKey(rawBrand);
  if (brandStoreHit) {
    const aliases = new Set<string>(brandStoreHit.aliases);
    const cleanedRawBrand = cleanOfficialEntityDisplayName(rawBrand);
    if (cleanedRawBrand && cleanedRawBrand !== brandStoreHit.brand) {
      aliases.add(cleanedRawBrand);
    }
    return {
      brand: brandStoreHit.brand,
      kind: 'store',
      aliases: Array.from(aliases).slice(0, 4),
    };
  }

  const ownerStoreHit = lookupStoreKey(rawOwner);
  if (ownerStoreHit) {
    // 若 brandOwner 是已知商超，但 brandName 是明确第三方大品牌（如可口可乐/雀巢），不应归到商超
    const thirdPartyCn = lookupOfficialCnBrand(rawBrand);
    if (!thirdPartyCn) {
      const aliases = new Set<string>(ownerStoreHit.aliases);
      const cleanedRawBrand = cleanOfficialEntityDisplayName(rawBrand);
      if (cleanedRawBrand && cleanedRawBrand !== ownerStoreHit.brand && cleanedRawBrand.length <= 30) {
        aliases.add(cleanedRawBrand);
      }
      return {
        brand: ownerStoreHit.brand,
        kind: 'store',
        aliases: Array.from(aliases).slice(0, 4),
      };
    }
  }

  // 3. 动态识别欧美/日韩真实区域性超市、药妆、烘焙、咖啡或餐饮连锁（排除纯食品制造商）
  if (
    rawOwner &&
    RETAIL_STORE_OWNER_RE.test(rawOwner) &&
    !MANUFACTURER_NOT_STORE_RE.test(rawOwner)
  ) {
    // 若 brandName 本身是已知第三方知名包装品牌，则仍按包装品牌处理
    const thirdPartyBrand = lookupOfficialCnBrand(rawBrand);
    if (!thirdPartyBrand) {
      const displayOwner = cleanOfficialEntityDisplayName(rawOwner);
      if (displayOwner.length >= 2 && displayOwner.length <= 36 && !/^\d+$/.test(displayOwner)) {
        const aliases = [displayOwner];
        const cleanB = cleanOfficialEntityDisplayName(rawBrand);
        if (cleanB && cleanB.toLowerCase() !== displayOwner.toLowerCase() && cleanB.length <= 30) {
          aliases.push(cleanB);
        }
        return {
          brand: displayOwner,
          kind: 'store',
          aliases,
        };
      }
    }
  }

  // 4. 若 Open Food Facts 缺失品牌但自带门店标签且与自有商品匹配
  if (!rawBrand && !rawOwner && storesTags && storesTags.length > 0) {
    for (const tag of storesTags) {
      const hit = lookupStoreKey(tag);
      if (hit) return hit;
    }
    return null;
  }

  // 5. 包装食品品牌（有公认中文名用中文，否则保留官方规范英文名）
  const cnFromBrand = lookupOfficialCnBrand(rawBrand);
  if (cnFromBrand) {
    const cleanB = cleanOfficialEntityDisplayName(rawBrand);
    return {
      brand: cnFromBrand,
      kind: 'brand',
      aliases: cleanB && cleanB !== cnFromBrand ? [cleanB] : [],
    };
  }
  const cnFromOwner = lookupOfficialCnBrand(rawOwner);
  if (cnFromOwner && (!rawBrand || normalizeLookupKey(rawBrand) === normalizeLookupKey(rawOwner))) {
    const cleanO = cleanOfficialEntityDisplayName(rawOwner);
    return {
      brand: cnFromOwner,
      kind: 'brand',
      aliases: cleanO && cleanO !== cnFromOwner ? [cleanO] : [],
    };
  }

  const candidateRaw = rawBrand || rawOwner;
  if (!candidateRaw) return null;
  const cleaned = cleanOfficialEntityDisplayName(candidateRaw);
  if (cleaned.length < 2 || cleaned.length > 34) return null;
  // 排除纯数字、无意义占位、日韩假名/谚文品牌名（未提供中文或英文官方名时）
  if (/^[\d\W_]+$/.test(cleaned)) return null;
  if (/[\u3040-\u30ff\uac00-\ud7af]/.test(cleaned)) return null;
  if (
    /^(unknown|none|n\/a|other|generic|private label|unbranded|assorted|various|not\s+a\s+branded\s+item|no\s+brand\s+item)$/i.test(
      cleaned
    )
  ) {
    return null;
  }

  return {
    brand: cleaned,
    kind: 'brand',
    aliases: [],
  };
}
