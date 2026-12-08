import type { CategoryOption } from '@/service/api/category';

interface TitleRule {
  title: RegExp;
  categories: string[];
  exclude?: RegExp;
  priority?: number;
}

const deviceAccessories = /保护[壳套膜]|手机壳|平板壳|电脑包|钢化膜|支架|数据线|充电|转接|配件|键盘|鼠标|触控笔|电容笔|耳机套/;
// 分类名称使用同义词列表，按精确品类到上级品类排列；只选择接口中实际存在的分类。
const rules: TitleRule[] = [
  { title: /ipad|平板电脑|平板/i, categories: ['平板电脑', '电脑整机', '手机数码'], exclude: deviceAccessories, priority: 280 },
  { title: /iphone|智能手机|手机|华为\s*mate\s*\d|galaxy\s*[sz]\d/i, categories: ['手机', '智能手机', '手机通讯', '手机数码'], exclude: deviceAccessories, priority: 280 },
  { title: /macbook|笔记本电脑|游戏本|轻薄本|商务本|chromebook/i, categories: ['笔记本', '笔记本电脑', '电脑整机'], exclude: deviceAccessories, priority: 280 },
  { title: /台式电脑|电脑主机|imac|迷你主机|mini\s*pc/i, categories: ['台式机', '一体机', '电脑整机'], exclude: deviceAccessories, priority: 280 },
  { title: /ipad.*(?:壳|套|膜|键盘|触控笔)|平板.*(?:保护|配件)|apple\s*pencil/i, categories: ['平板电脑配件', '数码配件'] },
  { title: /手机.*(?:保护壳|保护套)|iphone.*(?:壳|套)/i, categories: ['手机壳', '手机配件'] },
  { title: /钢化膜|手机贴膜/i, categories: ['手机贴膜', '手机膜', '手机配件'] },
  { title: /充电宝|移动电源|power\s*bank/i, categories: ['移动电源', '手机配件'] },
  { title: /数据线|usb[- ]?c.*线|type[- ]?c.*线|lightning.*线/i, categories: ['数据线', '手机配件'] },
  { title: /快充头|氮化镓|充电头/i, categories: ['充电器', '手机配件'] },
  { title: /airpods|蓝牙耳机|无线耳机|buds\b/i, categories: ['蓝牙', '无线耳机', '蓝牙耳机', '耳机', '影音娱乐'], exclude: /保护[壳套]|耳机套|配件/ },
  { title: /有线耳机|有线耳麦/i, categories: ['有线耳机', '耳机', '影音娱乐'] },
  { title: /apple\s*watch|智能手表|运动手表/i, categories: ['智能手表', '智能设备'], exclude: /表带|贴膜|保护|充电/ },
  { title: /智能手环|运动手环/i, categories: ['智能手环', '智能设备'] },
  { title: /ps[45]\b|playstation|xbox|任天堂|switch.*(?:主机|游戏机)/i, categories: ['游戏机', '游戏设备'], exclude: /手柄|游戏卡|保护|配件/ },
  { title: /单反|微单|数码相机|拍立得/i, categories: ['摄影摄像'], exclude: /镜头|相机包|电池|配件/ },
  { title: /gopro|运动相机/i, categories: ['运动相机', '摄像机', '摄影摄像'] },
  { title: /无人机|航拍机/i, categories: ['无人机', '智能设备'], exclude: /配件|电池|桨叶/ },
  { title: /ssd|固态硬盘/i, categories: ['固态硬盘', '电脑组件'] },
  { title: /显卡|geforce|rtx\s*\d/i, categories: ['显卡', '电脑组件'], exclude: /笔记本|游戏本|整机|主机/ },
  { title: /路由器|wifi\s*[67]|mesh.*路由/i, categories: ['路由器', '网络产品'] },
  { title: /u盘|usb.*闪存/i, categories: ['U盘', '存储卡', '外设产品'] },
  { title: /机械键盘|无线键盘/i, categories: ['键盘', '外设产品'] },
  { title: /显示器|电竞屏/i, categories: ['显示器', '电脑组件'] },
  { title: /激光打印|喷墨打印|打印机/i, categories: ['打印机', '办公设备'], exclude: /墨盒|硒鼓|墨水|打印纸/ },
  { title: /中性笔|签字笔|水性笔/i, categories: ['中性笔', '书写工具'] },
  { title: /记事本|手账本|日记本/i, categories: ['笔记本记事本', '本册纸签'] },
  { title: /a4.*纸|复印纸|打印纸/i, categories: ['复印纸', '办公用纸'] },
  { title: /液晶电视|智能电视|oled.*电视/i, categories: ['电视', '家用电器'], exclude: /遥控器|支架|配件/ },
  { title: /滚筒洗衣机|波轮洗衣机|洗烘一体/i, categories: ['洗衣机', '家用电器'] },
  { title: /电冰箱|对开门冰箱|十字.*冰箱/i, categories: ['冰箱', '家用电器'] },
  { title: /挂式空调|柜式空调|变频空调|空调挂机/i, categories: ['空调', '家用电器'], exclude: /遥控器|配件|清洗/ },
  { title: /油烟机|抽油烟机/i, categories: ['油烟机', '烟机', '厨卫大电'] },
  { title: /扫拖机器人|扫地机|扫地机器人/i, categories: ['扫地机器人', '清洁电器'] },
  { title: /洗地机|吸拖一体/i, categories: ['洗地机', '清洁电器'] },
  { title: /吸尘器|除螨仪/i, categories: ['清洁电器'] },
  { title: /空气炸锅/i, categories: ['空气炸锅', '厨房小电'] },
  { title: /电饭煲|电饭锅/i, categories: ['电饭煲', '厨房小电'] },
  { title: /破壁机|榨汁机|豆浆机/i, categories: ['厨房小电'] },
  { title: /咖啡机|胶囊咖啡机/i, categories: ['咖啡机', '厨房小电'], exclude: /清洁片|胶囊咖啡粉/ },
  { title: /吹风机|电吹风/i, categories: ['电吹风', '吹风机', '个护健康'] },
  { title: /电动牙刷|冲牙器|洁牙器/i, categories: ['个护健康'], exclude: /替换刷头/ },
  { title: /剃须刀|刮胡刀/i, categories: ['剃须刀', '个护健康'] },
  { title: /口红|唇釉|唇泥|lipstick/i, categories: ['口红', '唇膏', '香水彩妆', '美妆'] },
  { title: /粉底液|气垫|遮瑕|散粉|定妆粉/i, categories: ['粉底', '底妆', '香水彩妆', '美妆'] },
  { title: /眼影盘|睫毛膏|眼线笔|眉笔/i, categories: ['眼部彩妆', '香水彩妆', '美妆'] },
  { title: /面霜|保湿乳|润肤乳|乳液/i, categories: ['面霜', '乳液', '面部护肤', '护肤', '美妆'] },
  { title: /精华液|精华露|精华水|安瓶/i, categories: ['精华', '精华液', '面部护肤', '美妆'] },
  { title: /洗面奶|洁面乳|洁面泡沫/i, categories: ['洁面', '面部护肤', '美妆'] },
  { title: /防晒霜|防晒乳|防晒喷雾/i, categories: ['防晒', '面部护肤', '美妆'] },
  { title: /香水|淡香精|古龙水/i, categories: ['香水', '香水彩妆'], exclude: /车载|汽车/ },
  { title: /洗发露|洗发水|洗头膏/i, categories: ['洗发水', '洗发护发'] },
  { title: /护发素|发膜|护发精油/i, categories: ['洗发护发'] },
  { title: /沐浴露|沐浴乳|香皂/i, categories: ['身体护理'] },
  { title: /卫生巾|卫生棉条|安心裤/i, categories: ['卫生巾', '女性护理'] },
  { title: /抽纸|卷纸|面巾纸|厨房纸/i, categories: ['纸品清洗'] },
  { title: /洗衣液|洗衣凝珠|洗衣粉/i, categories: ['家庭清洁'] },
  { title: /洗洁精|餐具净/i, categories: ['洗洁精', '家庭清洁'] },
  { title: /t[- ]?shirt|短袖|半袖|体恤/i, categories: ['T恤', '服饰内衣', '服装', '服饰'] },
  { title: /连帽衫|hoodie|卫衣/i, categories: ['卫衣', '服饰内衣'] },
  { title: /羽绒服|羽绒外套/i, categories: ['羽绒服', '服饰内衣'] },
  { title: /连衣裙|半身裙|百褶裙/i, categories: ['女装'] },
  { title: /牛仔裤|jeans/i, categories: ['牛仔裤', '服饰内衣'] },
  { title: /文胸|胸罩|bra\b/i, categories: ['文胸', '内衣'] },
  { title: /睡衣|家居服/i, categories: ['睡衣', '家居服', '内衣'] },
  { title: /运动鞋|跑鞋|跑步鞋|sneakers/i, categories: ['跑步鞋', '运动鞋', '运动鞋包', '鞋靴', '运动'] },
  { title: /篮球鞋|球鞋/i, categories: ['篮球鞋', '运动鞋包', '鞋靴'] },
  { title: /高跟鞋|单鞋|玛丽珍鞋/i, categories: ['时尚女鞋'] },
  { title: /双肩包|背包|书包/i, categories: ['功能箱包'] },
  { title: /行李箱|拉杆箱|旅行箱/i, categories: ['拉杆箱', '行李箱', '功能箱包'] },
  { title: /手提包|斜挎包|腋下包/i, categories: ['手提包', '单肩包', '潮流女包'] },
  { title: /机械表|石英表|腕表/i, categories: ['钟表'], exclude: /表带|配件/ },
  { title: /项链|吊坠|戒指|耳钉|手镯/i, categories: ['珠宝首饰', '首饰'] },
  { title: /婴儿奶粉|婴幼儿奶粉|配方奶粉|成长奶粉/i, categories: ['奶粉', '母婴玩具'] },
  { title: /纸尿裤|拉拉裤|尿不湿/i, categories: ['纸尿裤', '拉拉裤', '尿裤湿巾'], exclude: /成人|老人/ },
  { title: /婴儿推车|婴儿车|遛娃车/i, categories: ['婴儿推车', '童车童床'] },
  { title: /奶瓶|吸奶器|安抚奶嘴/i, categories: ['喂养用品'] },
  { title: /婴儿米粉|宝宝辅食|磨牙饼干/i, categories: ['米粉', '营养辅食'] },
  { title: /积木|lego|乐高|拼插玩具/i, categories: ['积木', '拼插积木', '玩具'] },
  { title: /毛绒玩具|公仔|玩偶|盲盒/i, categories: ['毛绒玩具', '潮玩', '玩具'] },
  { title: /猫罐头|猫冻干|猫粮/i, categories: ['猫粮', '宠物生活'] },
  { title: /狗粮|犬粮|狗罐头/i, categories: ['狗粮', '宠物生活'] },
  { title: /猫砂|猫抓板|宠物窝|宠物用品/i, categories: ['宠物生活'] },
  { title: /坚果|核桃仁|腰果|开心果/i, categories: ['坚果炒货', '休闲食品'] },
  { title: /薯片|虾条|爆米花/i, categories: ['膨化食品', '休闲食品'] },
  { title: /饼干|巧克力|糖果|糕点/i, categories: ['休闲食品'] },
  { title: /方便面|螺蛳粉|自热火锅|速食/i, categories: ['方便食品', '粮油调味'] },
  { title: /纯牛奶|酸奶|乳饮料|燕麦奶/i, categories: ['牛奶', '乳制品', '饮料冲调'] },
  { title: /咖啡豆|挂耳咖啡|速溶咖啡|咖啡粉/i, categories: ['咖啡', '饮料冲调'] },
  { title: /绿茶|红茶|普洱|乌龙|铁观音|龙井/i, categories: ['茗茶'] },
  { title: /白酒|酱香型|茅台|五粮液/i, categories: ['白酒', '中外名酒'] },
  { title: /红酒|葡萄酒|威士忌|whisky|whiskey/i, categories: ['中外名酒'] },
  { title: /生抽|老抽|酱油|食用油|橄榄油/i, categories: ['粮油调味'] },
  { title: /床单|被套|四件套|床笠/i, categories: ['床品套件', '床上用品'] },
  { title: /羽绒被|蚕丝被|棉被|枕头|枕芯/i, categories: ['床上用品'] },
  { title: /保温杯|马克杯|水杯|随行杯/i, categories: ['水具'] },
  { title: /炒锅|不粘锅|煎锅|汤锅/i, categories: ['烹饪锅具'] },
  { title: /收纳箱|整理箱|收纳盒/i, categories: ['收纳用品'] },
  { title: /沙发|餐桌|书桌|衣柜|床垫/i, categories: ['家具', '家装建材'] },
  { title: /吸顶灯|吊灯|台灯|落地灯/i, categories: ['灯饰照明', '灯具'] },
  { title: /水龙头|花洒|马桶|坐便器/i, categories: ['厨房卫浴', '卫浴'] },
  { title: /智能门锁|指纹锁/i, categories: ['智能门锁', '锁具五金'] },
  { title: /电钻|冲击钻|角磨机|电锯/i, categories: ['电动工具', '工业品'] },
  { title: /螺丝刀|扳手|钳子|套筒工具/i, categories: ['手动工具', '工业品'] },
  { title: /万用表|测距仪|水平仪/i, categories: ['仪器仪表', '工业品'] },
  { title: /安全帽|劳保鞋|防护手套/i, categories: ['个人防护', '工业品'] },
  { title: /机油|润滑油|汽车滤芯/i, categories: ['维修保养', '汽车用品'] },
  { title: /行车记录仪|车载冰箱|车载充电器/i, categories: ['车载电器'] },
  { title: /汽车脚垫|汽车坐垫|方向盘套/i, categories: ['汽车装饰', '汽车用品'] },
  { title: /洗车液|车蜡|洗车机/i, categories: ['美容清洗', '汽车用品'] },
  { title: /瑜伽垫|瑜伽砖|瑜伽球/i, categories: ['瑜伽用品', '健身训练'] },
  { title: /哑铃|杠铃|壶铃|弹力带/i, categories: ['哑铃', '健身训练'] },
  { title: /帐篷|天幕|睡袋|露营/i, categories: ['户外装备'] },
  { title: /钓竿|鱼竿|鱼线|鱼钩/i, categories: ['鱼竿', '垂钓用品'] },
  { title: /泳衣|泳裤|泳镜|泳帽/i, categories: ['游泳用品'] },
  { title: /自行车|山地车|公路车/i, categories: ['自行车', '骑行运动'], exclude: /车灯|头盔|配件/ },
  { title: /蛋白粉|鱼油|维生素|益生菌|辅酶q10/i, categories: ['营养成分', '营养健康'] },
  { title: /血压计|血糖仪|制氧机|雾化器/i, categories: ['保健器械'] },
  { title: /隐形眼镜|美瞳/i, categories: ['隐形眼镜'], exclude: /护理液|眼镜盒/ },
  { title: /绘本|故事书|儿童读物/i, categories: ['绘本', '童书'] },
  { title: /教材|教辅|练习册|真题|试卷/i, categories: ['教材教辅'] },
  { title: /小说|散文|诗集/i, categories: ['小说', '文学'] },
  { title: /吉他|钢琴|电子琴|小提琴|尤克里里/i, categories: ['乐器'], exclude: /琴弦|琴包|配件/ },
  { title: /鲜花|花束|玫瑰花|康乃馨/i, categories: ['鲜花'], exclude: /种子|花苗|盆栽/ },
  { title: /盆栽|多肉|绿植|花盆|营养土/i, categories: ['绿植园艺'] },
  { title: /种子|化肥|农药/i, categories: ['大田种植', '绿植园艺'] },
  { title: /礼盒|伴手礼|生日礼物/i, categories: ['礼品'] }
];

const contexts = [
  { title: /童装|童鞋|儿童|宝宝|婴儿|婴幼儿|男童|女童/, path: /童装|童鞋|母婴|童书/ },
  { title: /男装|男士|男款|男生/, path: /男装|男士|男鞋|男包/ },
  { title: /女装|女士|女款|女生/, path: /女装|女鞋|女包|女性/ },
  { title: /运动|健身|跑步|篮球|足球|瑜伽/, path: /运动|健身|户外/ },
  { title: /汽车|车载|车用/, path: /汽车|车载/ },
  { title: /宠物|猫|狗|犬/, path: /宠物/ },
  { title: /进口/, path: /进口/ },
  { title: /成人|老人/, path: /成人/ },
  { title: /二手|中古|翻新/, path: /二手/ }
];

function normalize(text: string) {
  return text.normalize('NFKC').toLowerCase().replace(/[-\s]/g, '');
}
function words(label: string) {
  return label.split(/[/／、&，,（）()]+/).map(normalize).filter(word => word.length > 1);
}

export function matchTitleCategory(title: string, options: CategoryOption[]): string | undefined {
  const text = normalize(title);
  if (!text) return;
  const containsWord = (word: string) => /^[a-z0-9]+$/.test(word)
    ? new RegExp(`\\b${word}\\b`, 'i').test(title.normalize('NFKC'))
    : text.includes(word);
  const activeRules = rules.filter(rule => rule.title.test(title) && !rule.exclude?.test(title));
  const candidates: Array<{ id: string; score: number; path: string[] }> = [];
  function visit(nodes: CategoryOption[], parents: CategoryOption[]) {
    for (const node of nodes) {
      const path = [...parents, node];
      const names = path.map(item => item.label).join('/');
      if (/二手/.test(names) && !/二手|中古|翻新/.test(title)) continue;
      const tokens = words(node.label);
      const direct = tokens.filter(containsWord);
      let score = direct.length ? 200 + Math.max(...direct.map(word => word.length)) * 10 : 0;
      for (const rule of activeRules) {
        const index = rule.categories.findIndex(category => tokens.includes(normalize(category)));
        if (index >= 0) {
          // 标题本身命中的分类优先；俗称可回落到规则指定的上级分类。
          score = Math.max(score, (rule.priority ?? 190) - index * 10);
        }
      }
      if (score) {
        for (const context of contexts) {
          if (context.title.test(title) && context.path.test(names)) score += 35;
        }
        // 祖先名称可以帮助区分同名的办公用品、服饰、母婴等分类。
        for (const parent of parents) {
          if (words(parent.label).some(containsWord)) score += 15;
        }
        candidates.push({ id: node.value, score, path: path.map(item => item.value) });
      }
      visit(node.children || [], path);
    }
  }
  visit(options, []);
  candidates.sort((a, b) => b.score - a.score || b.path.length - a.path.length);
  if (!candidates.length) return;
  const best = candidates.filter(candidate => candidate.score === candidates[0].score);
  if (best.length === 1) return best[0].id;
  // 同名叶子无法区分时选择共同上级，不按接口顺序猜测某个子类。
  const common = best[0].path.filter((id, index) => best.every(candidate => candidate.path[index] === id));
  return common.at(-1);
}
