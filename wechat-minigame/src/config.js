'use strict';

// ==================== 核心数值与提审合规全套配置 ====================
const CONFIG = {
  maxCaughtStrikes: 3,       // 被抓 3 次结束
  baseRoundSec: 90,          // 一局约 90 秒（09:00 -> 18:00）
  deskRate: 14.5,            // 工位基础摸鱼收益 ¥/秒
  colleagueRate: 19.0,       // 同事区收益 ¥/秒
  pantryRate: 16.5,          // 茶水间吃瓜收益 ¥/秒
  restRate: 24.0,            // 休息区最高收益（先进口袋，回工位存入）
  fishInterval: 0.45,
  banweiRiseBusy: 6.0,
  banweiDropSlack: 13.0,
  banweiDropColleague: 20.0,
  suspicionRiseNear: 10.5,
  suspicionRiseStare: 38.0,
  suspicionDropBusy: 16.0,
  restAlertRise: 12.0,       // 休息区摸太久疲劳提醒槽，满 100 引来老板
  restAlertCool: 17.0,
  feverDuration: 9.0,
  intelDuration: 14.0,
  reverseDuration: 8.0,
  catchCooldown: 2.2
};

// 四个提审安全命名区域（严禁敏感字眼）
const ZONES = [
  {
    id: 0, name: '工位', fullName: '工位·经典摸鱼', icon: '🐟', color: '#4dff9e',
    idleText: '按住摸鱼 · 松手切Excel', activeText: '正在抽屉摸咸鱼！',
    subTip: '基础稳健收益 · 喂鱼进化 · 存入口袋现金'
  },
  {
    id: 1, name: '同事', fullName: '同事·好感搭子', icon: '🤝', color: '#f472b6',
    idleText: '按住请咖啡涨好感', activeText: '正在和搭子唠嗑！',
    subTip: '好感达标后咳嗽打掩护免抓 1 次'
  },
  {
    id: 2, name: '茶水间', fullName: '茶水间·八卦情报', icon: '☕', color: '#fbbf24',
    idleText: '按住嗑瓜子聊八卦', activeText: '正在茶水间吃大瓜！',
    subTip: '攒满掉八卦卡 + 透视老板巡逻路线'
  },
  {
    id: 3, name: '休息区', fullName: '休息区·高危口袋', icon: '🛋️', color: '#38bdf8',
    idleText: '按住狂薅口袋现金', activeText: '正在休息区高薪摸鱼！',
    subTip: '收益最高！钱先进口袋，回工位才存入'
  }
];

// 6 个递进关卡（完全对齐需求文档命名与氛围）
const LEVELS = [
  {
    id: 1, name: '周一淡淡的死感', duration: 86, target: 420,
    bossName: '画饼老吴', bossSpeed: 1.0, warnTime: 2.2, stareTime: 2.5,
    eventInterval: [13, 18], fakeoutChance: 0.22,
    theme: { bgTop: '#162033', bgBot: '#243046', wall: '#2b3850', accent: '#60a5fa', weather: 'rain' }
  },
  {
    id: 2, name: '周二画饼日', duration: 88, target: 580,
    bossName: '大饼总监', bossSpeed: 1.15, warnTime: 2.0, stareTime: 2.6,
    eventInterval: [11.5, 16], fakeoutChance: 0.28,
    theme: { bgTop: '#2e1d14', bgBot: '#43281b', wall: '#4e3224', accent: '#fb923c', weather: 'steam' }
  },
  {
    id: 3, name: '周三卷王告密', duration: 90, target: 760,
    bossName: 'PPT巨人', bossSpeed: 1.28, warnTime: 1.85, stareTime: 2.75,
    eventInterval: [10, 14.5], fakeoutChance: 0.34,
    theme: { bgTop: '#2a121b', bgBot: '#401826', wall: '#4a1f2e', accent: '#fb7185', weather: 'alert' }
  },
  {
    id: 4, name: '周四疯狂星期四', duration: 92, target: 960,
    bossName: '霓虹显眼包', bossSpeed: 1.4, warnTime: 1.72, stareTime: 2.85,
    eventInterval: [9, 13], fakeoutChance: 0.38,
    theme: { bgTop: '#211036', bgBot: '#361759', wall: '#3e1f63', accent: '#e879f9', weather: 'neon' }
  },
  {
    id: 5, name: '周五去班味大作战', duration: 94, target: 1180,
    bossName: '墨镜老吴', bossSpeed: 1.52, warnTime: 1.6, stareTime: 2.95,
    eventInterval: [8, 12], fakeoutChance: 0.42,
    theme: { bgTop: '#10291d', bgBot: '#183f2c', wall: '#204934', accent: '#4ade80', weather: 'toxic' }
  },
  {
    id: 6, name: '周末加班地狱', duration: 96, target: 1450,
    bossName: '周一本身', bossSpeed: 1.66, warnTime: 1.48, stareTime: 3.05,
    eventInterval: [7.2, 10.8], fakeoutChance: 0.48,
    theme: { bgTop: '#140c24', bgBot: '#291030', wall: '#2c173d', accent: '#facc15', weather: 'storm' }
  }
];

// 开局抽取「今日规则」
const DAILY_RULES = [
  { id: 'bonus15', title: '摸鱼补贴日', desc: '全区摸鱼收益 +15%', salaryMult: 1.15 },
  { id: 'gossipUp', title: '茶水间爆料日', desc: '茶水间八卦充能 +30%', gossipMult: 1.3 },
  { id: 'calmRest', title: '空调舒适日', desc: '休息区警觉涨速 -20%', restAlertMult: 0.8 },
  { id: 'fastBoss', title: '高危冲刺日', desc: '老板巡逻 +10%，全区收益 +25%', bossMult: 1.1, salaryMult: 1.25 }
];

// 12 种肉鸽构筑三选一强化（合规原创）
const ROGUE_CARDS = [
  { id: 'laowuGaze', ico: '👀', tag: '工位流', name: '老吴的凝视', desc: '工位摸鱼收益 +35%，鱼干产出加快' },
  { id: 'restVip', ico: '🛋️', tag: '口袋流', name: '休息区VIP卡', desc: '休息区口袋收益 +65%，警觉上涨 +15%' },
  { id: 'coffeeBond', ico: '☕', tag: '同事流', name: '冰美式交情', desc: '同事好感涨速 +50%，好感掩护冷却更快' },
  { id: 'gossipRadar', ico: '📡', tag: '情报流', name: '八卦雷达', desc: '茶水间八卦充能 +40%，老板预警 +0.6s' },
  { id: 'dualScreen', ico: '🖥️', tag: '稳健流', name: '双屏摸鱼', desc: '松手装忙时仍保留 25% 被动收益' },
  { id: 'extraCough', ico: '🗣️', tag: '同事流', name: '默契暗号', desc: '同事好感 ≥30 时额外多挡 1 次抓包' },
  { id: 'thickFace', ico: '🧱', tag: '生存流', name: '厚脸皮护盾', desc: '怀疑值上涨速度降低 25%' },
  { id: 'paidSprint', ico: '⚡', tag: '游击流', name: '带薪疾跑', desc: '切区瞬间降低 6 点怀疑值，逃离更顺滑' },
  { id: 'fishMagnet', ico: '🧲', tag: '暴击流', name: '鱼干暴击', desc: '工位吐鱼干有 18% 概率触发双倍奖金' },
  { id: 'metronome', ico: '🎵', tag: '狂热流', name: '摸鱼节拍器', desc: 'Fever 摆烂狂热持续时间 +50%' },
  { id: 'privacyFilm', ico: '📱', tag: '隐匿流', name: '防窥钢化膜', desc: '老板预警阶段怀疑增长减少 35%' },
  { id: 'laowuAura', ico: '🐟', tag: '进化流', name: '老吴护体', desc: '抽屉咸鱼每进化 1 级，全区收益 +8%' }
];

// 8 张八卦卡（茶水间掉落，最多装备 4 张，自动记入图鉴）
const GOSSIP_CARDS = [
  { id: 'pptWig', ico: '💇', name: '老板假发是PPT做的', desc: '老板预警时间额外 +0.7s' },
  { id: 'topDirt', ico: '📸', name: '卷王的摸鱼截图', desc: '获得时立刻清空 25 点怀疑值' },
  { id: 'teaMaster', ico: '🍵', name: '茶水间情报网', desc: '每次聊八卦额外掉 ¥30 吃瓜奖' },
  { id: 'acRemote', ico: '❄️', name: '空调遥控器在我这', desc: '老板巡逻速度降低 15%' },
  { id: 'pieGuokui', ico: '🫓', name: '画饼转化锅盔', desc: '老板画饼反送 +¥45 精神补贴' },
  { id: 'sofaCoupon', ico: '🎟️', name: '午休沙发通行证', desc: '休息区警觉涨速减半' },
  { id: 'officeBuddy', ico: '🤝', name: '工位好搭子', desc: '同事好感自动缓慢 +1/秒' },
  { id: 'hrAlt', ico: '🕶️', name: '神秘护身符', desc: '被抓时 30% 概率触发“假装没看见”' }
];

// 同事好感 30 & 65 搞笑职场对话（完全合规）
const DIALOGUES = {
  30: {
    speaker: '摸鱼搭子 · 同事小陈',
    text: '“你显示器头上为什么总飘着一股咸鱼味？”',
    choices: [
      { label: '“因为我心里养了一条老吴”', hint: '好感 +20，同事区收益 +30%', effect: 'c30A' },
      { label: '“别问，快帮我望风！”', hint: '怀疑 -12，好感 +8', effect: 'c30B' }
    ]
  },
  65: {
    speaker: '摸鱼搭子 · 同事小陈',
    text: '“18:00 到了要不要一起拼单冲出大楼？”',
    choices: [
      { label: '“工牌已经长腿在门口等了！”', hint: '好感 +25，同事区收益翻倍', effect: 'c65A' },
      { label: '“我先改完这份终极版PPT”', hint: '工作进度 +8%，班味 +12%', effect: 'c65B' }
    ]
  }
};

// 今日任务池（每局随机抽 3 个）
const TASKS = [
  { id: 'visit4', label: '四个区域各打卡 1 次', target: 4, reward: 100 },
  { id: 'fav50', label: '同事好感达到 50', target: 50, reward: 120 },
  { id: 'extract180', label: '休息区安全存回 ¥180', target: 180, reward: 150 },
  { id: 'gossip2', label: '茶水间刷出 2 张八卦卡', target: 2, reward: 120 },
  { id: 'evo1', label: '工位喂鱼进化 1 次', target: 1, reward: 100 },
  { id: 'dodge3', label: '在老板盯人下成功装忙 3 次', target: 3, reward: 130 }
];

// 抽屉宠物鱼 4 阶进化
const FISH_EVOS = [
  { lv: 1, name: '咸鱼仔', cost: 0, color: '#7dd3fc' },
  { lv: 2, name: '倔强胖头鱼', cost: 8, color: '#38bdf8' },
  { lv: 3, name: '老吴预备役', cost: 15, color: '#f59e0b' },
  { lv: 4, name: '老吴本吴', cost: 24, color: '#fde047' }
];

// 局外摸鱼点永久升级（纯免费局内赚取，绝无内购）
const UPGRADES = [
  { id: 'fishBag', ico: '🎒', name: '加厚鱼干袋', desc: '全区基础收益 +10%/级', maxLv: 5, baseCost: 35, stepCost: 35 },
  { id: 'thickSkin', ico: '🛡️', name: '工位厚脸皮', desc: '怀疑涨速 -8%/级', maxLv: 5, baseCost: 40, stepCost: 35 },
  { id: 'espresso', ico: '☕', name: '美式社交力', desc: '好感与八卦速度 +15%/级', maxLv: 5, baseCost: 40, stepCost: 35 },
  { id: 'sofaPad', ico: '🛋️', name: '静音软坐垫', desc: '休息区警觉涨速 -10%/级', maxLv: 5, baseCost: 35, stepCost: 35 }
];

const NPC_LEADERBOARD = [
  { name: '老吴本吴', tag: '终极画饼王', score: 1520 },
  { name: '卷王陀螺', tag: '高能告密手', score: 1210 },
  { name: '卡皮巴拉', tag: '茶水间泡澡神', score: 1020 },
  { name: '哈基米', tag: '工位预警猫', score: 890 },
  { name: '行政大姐', tag: '八卦情报王', score: 740 },
  { name: '同事小陈', tag: '咳嗽掩护侠', score: 610 },
  { name: '实习生小王', tag: '带薪萌新', score: 430 }
];

const QUICK_NAMES = ['吗喽本喽', '工位影帝', '摸鱼宗师', '咸鱼战神', '吃瓜局长', '下班先锋'];

const DANMAKU_POOL = [
  '老吴——', '那个那个那个…老板来了！', '退退退！', '班味浓得呛眼睛',
  '淡淡的死感拉满', '棘背龙形态启动！', '快切回工位存钱！', '哈基米大军出击！',
  '世界是个草台班子', '对齐一下颗粒度', '已老实，求放过', '18:00 冲刺下班！'
];

module.exports = {
  CONFIG, ZONES, LEVELS, DAILY_RULES, ROGUE_CARDS, GOSSIP_CARDS,
  DIALOGUES, TASKS, FISH_EVOS, UPGRADES, NPC_LEADERBOARD, QUICK_NAMES, DANMAKU_POOL
};
