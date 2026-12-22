'use strict';

const {
  CONFIG, ZONES, LEVELS, DAILY_RULES, ROGUE_CARDS, GOSSIP_CARDS,
  DIALOGUES, TASKS, FISH_EVOS, UPGRADES, DANMAKU_POOL, QUICK_NAMES
} = require('./config');

function randRange(a, b) {
  return a + Math.random() * (b - a);
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function computeTitle(won, zoneTimes, salary, target) {
  const total = zoneTimes[0] + zoneTimes[1] + zoneTimes[2] + zoneTimes[3];
  const shares = total > 0.2 ? zoneTimes.map(v => v / total) : [1, 0, 0, 0];
  let maxIdx = 0;
  for (let i = 1; i < 4; i++) {
    if (shares[i] > shares[maxIdx]) maxIdx = i;
  }
  const activeZones = shares.filter(s => s >= 0.14).length;

  let title = '咸鱼宗师';
  let quote = '老吴巡逻八百回，我的抽屉小鱼干堆成山！';
  if (activeZones >= 3 && shares[maxIdx] < 0.48) {
    title = salary >= target ? '六边形摸鱼战士' : '端水大师';
    quote = '工位同事茶水休息区雨露均沾，时间管理之神！';
  } else if (maxIdx === 0) {
    title = salary >= target * 1.2 ? '咸鱼宗师' : '工位潜伏影帝';
    quote = '切 Excel 零帧起手，老板永远看不穿显示器头！';
  } else if (maxIdx === 1) {
    title = salary >= target * 1.1 ? '职场人气王' : '咖啡社交达人';
    quote = '同事一声咳嗽掩护，直接帮我躲过老吴死亡凝视！';
  } else if (maxIdx === 2) {
    title = salary >= target * 1.1 ? '部门情报局长' : '天选吃瓜人';
    quote = '满手八卦卡，老板还没迈步我已经透视路线！';
  } else {
    title = salary >= target ? '休息区撤离王' : '口袋现金猎手';
    quote = '在老吴推门前一秒携款撤回工位，心跳拉满！';
  }
  if (!won) {
    quote = '虽然主修【' + title + '】，但被抓满 3 次优化成二维码了！';
  }
  return { title, quote, shares, maxIdx };
}

function createGameEngine(storage, wxApi, callbacks) {
  const cb = callbacks || {};
  const state = {
    phase: 'MENU', // MENU / LEVELS / SHOP / CODEX / RANK / PLAYING / ROGUE / DIALOGUE / FAKE_END / PAUSED / RESULT
    returnPhase: 'MENU',
    levelIdx: clamp((storage.get().unlockedLevel || 1) - 1, 0, LEVELS.length - 1),
    totalTime: 0,
    elapsed: 0,
    dailyRule: DAILY_RULES[0],

    // 四大合规区域与瞬移过渡
    zone: 0,
    zoneVisualX: 0,
    zoneTimes: [0, 0, 0, 0],
    visitedZones: [true, false, false, false],
    hopAnim: 0,

    // 三条核心数值：老板怀疑值 / 班味浓度 / 工作进度
    suspicion: 0,
    banwei: 0,
    maxBanwei: 0,
    workProgress: 0,

    // 经济、口袋待存与被抓次数（3 次结束）
    salary: 0,
    pocketCash: 0,
    extractedTotal: 0,
    caughtCount: 0,
    catchCooldown: 0,
    wantedStars: 0,

    // 工位宠物鱼进化与鱼干
    fishCount: 0,
    fishStock: 0,
    fishEvoLv: 1,
    evoFlash: 0,

    // 同事好感与咳嗽掩护
    colleagueFavor: 0,
    colleagueBuffMult: 1.0,
    coughCharges: 0,
    coughUnlocked: false,
    dialogueDone: { 30: false, 65: false },
    activeDialogueKey: 30,

    // 茶水间八卦卡与情报透视
    gossipGauge: 0,
    gossipIds: [],
    intelLeft: 0,

    // 休息区警觉槽
    restAlert: 0,

    // 肉鸽三选一（30% & 65%）
    rogueIds: [],
    rogueMilestones: [false, false],
    rogueChoices: [],
    rogueRound: 0,

    // 今日 3 任务
    tasks: [],
    dodgedStares: 0,

    // 连击 & Fever 狂热
    feverGauge: 0,
    feverLeft: 0,
    comboTier: 1,
    slackStreak: 0,

    // 老板 4 状态 AI：BACK / WARN / FAKEOUT / STARE
    bossState: 'BACK',
    bossZone: 1,
    bossNextZone: 0,
    bossX: 1,
    bossTimer: 3.5,
    bossLearned: false,
    bossFavZone: 0,
    bossStareHandled: false,
    bossDodgedThisStare: false,

    // 抽象事件系统（弹幕/反转/假结局/分身/倒流/哈基米大军）
    eventTimer: 12,
    reverseLeft: 0,
    cloneLeft: 0,
    cloneZone: 2,
    rewindFlash: 0,
    hajimiArmy: [],
    danmaku: [],
    floatTips: [],
    bannerText: '',
    bannerColor: '#7c3aed',
    bannerLeft: 0,

    // 输入与反馈
    rawPressing: false,
    isSlacking: false,
    fishTimer: 0,
    quoteTimer: 0,
    shakeTime: 0,
    cryingLeft: 0,
    badgeRunProgress: 0,

    // 结算与名字输入
    won: false,
    stars: 0,
    pointsEarned: 0,
    titleInfo: null,
    playerName: storage.get().lastName || '吗喽本喽',
    scoreSaved: false,
    quickNameIdx: 0
  };

  function hasRogue(id) { return state.rogueIds.indexOf(id) !== -1; }
  function hasGossip(id) { return state.gossipIds.indexOf(id) !== -1; }
  function upLv(id) { return (storage.get().upgrades && storage.get().upgrades[id]) || 0; }

  function vibrate(type) {
    try {
      if (wxApi && typeof wxApi.vibrateShort === 'function') {
        wxApi.vibrateShort({ type: type || 'light' });
      }
    } catch (e) {}
  }

  function addTip(text, color) {
    state.floatTips.push({
      text: text,
      color: color || '#ffd166',
      x: 0.5 + (Math.random() - 0.5) * 0.24,
      y: 0.42 + (Math.random() - 0.5) * 0.08,
      life: 1.15,
      maxLife: 1.15
    });
    if (state.floatTips.length > 10) state.floatTips.shift();
  }

  function showBanner(text, color, sec) {
    state.bannerText = text;
    state.bannerColor = color || '#7c3aed';
    state.bannerLeft = sec || 3.8;
  }

  function spawnDanmaku(count, customText) {
    const colors = ['#ffffff', '#4dff9e', '#ffd166', '#fb7185', '#7dd3fc', '#fde047'];
    for (let i = 0; i < count; i++) {
      state.danmaku.push({
        text: customText || DANMAKU_POOL[Math.floor(Math.random() * DANMAKU_POOL.length)],
        x: 1.05 + i * 0.28,
        y: 0.16 + Math.random() * 0.34,
        speed: 0.24 + Math.random() * 0.14,
        color: colors[Math.floor(Math.random() * colors.length)]
      });
    }
    if (state.danmaku.length > 22) state.danmaku = state.danmaku.slice(-22);
  }

  function syncSlacking() {
    state.isSlacking = state.reverseLeft > 0 ? !state.rawPressing : state.rawPressing;
  }

  function setPressing(down) {
    state.rawPressing = !!down;
    syncSlacking();
  }

  function updateTasks() {
    let visitedCount = 0;
    for (let i = 0; i < 4; i++) if (state.visitedZones[i]) visitedCount++;
    state.tasks.forEach(t => {
      if (t.done) return;
      let val = t.cur;
      if (t.id === 'visit4') val = visitedCount;
      else if (t.id === 'fav50') val = state.colleagueFavor;
      else if (t.id === 'extract180') val = state.extractedTotal;
      else if (t.id === 'gossip2') val = state.gossipIds.length;
      else if (t.id === 'evo1') val = state.fishEvoLv - 1;
      else if (t.id === 'dodge3') val = state.dodgedStares;
      t.cur = Math.min(t.target, val);
      if (val >= t.target) {
        t.done = true;
        state.salary += t.reward;
        addTip('任务完成「' + t.label + '」+¥' + t.reward, '#4dff9e');
        vibrate('medium');
      }
    });
  }

  function bankPocketCash(reason) {
    if (state.pocketCash < 1) return;
    const amt = Math.floor(state.pocketCash);
    state.salary += amt;
    state.extractedTotal += amt;
    state.pocketCash = 0;
    addTip((reason || '安全存回工位') + ' +¥' + amt, '#4dff9e');
    vibrate('light');
    updateTasks();
  }

  function bustRestPocket(reason) {
    const lost = Math.floor(state.pocketCash);
    state.pocketCash = 0;
    state.restAlert = 0;
    state.shakeTime = 0.25;
    showBanner((reason || '休息区被抓！') + (lost > 0 ? ' 口袋 ¥' + lost + ' 清零！' : ''), '#dc2626', 3.6);
    addTip(lost > 0 ? '口袋 ¥' + lost + ' 清零啦！' : '休息区暴露！', '#ff4757');
    vibrate('heavy');
  }

  function switchZone(targetZone) {
    if (state.phase !== 'PLAYING') return;
    if (targetZone < 0 || targetZone > 3 || targetZone === state.zone) return;
    state.zone = targetZone;
    state.visitedZones[targetZone] = true;
    state.hopAnim = 1.0;
    state.shakeTime = 0.12;
    if (hasRogue('paidSprint')) state.suspicion = Math.max(0, state.suspicion - 6);
    if (targetZone === 0 && state.pocketCash >= 1) {
      bankPocketCash('携款回工位存入');
    } else {
      addTip('切换至 ' + ZONES[targetZone].icon + ZONES[targetZone].name, ZONES[targetZone].color);
    }
    vibrate('light');
    updateTasks();
  }

  function feedFishEvolution() {
    if (state.phase !== 'PLAYING' || state.fishEvoLv >= 4) return false;
    const next = FISH_EVOS[state.fishEvoLv];
    if (state.fishStock < next.cost) {
      addTip('鱼干不足，还差 ' + (next.cost - state.fishStock) + ' 条', '#fbbf24');
      return false;
    }
    state.fishStock -= next.cost;
    state.fishEvoLv += 1;
    state.evoFlash = 1.5;
    state.shakeTime = 0.18;
    spawnDanmaku(4, '咸鱼进化：Lv.' + state.fishEvoLv + ' ' + next.name + '！');
    addTip('进化成功！Lv.' + state.fishEvoLv + ' ' + next.name, '#ffd166');
    vibrate('medium');
    updateTasks();
    return true;
  }

  function openRogueModal(roundIdx) {
    state.phase = 'ROGUE';
    state.rogueRound = roundIdx;
    state.rawPressing = false;
    syncSlacking();
    const avail = ROGUE_CARDS.filter(c => state.rogueIds.indexOf(c.id) === -1);
    const picks = [];
    while (picks.length < 3 && avail.length > 0) {
      picks.push(avail.splice(Math.floor(Math.random() * avail.length), 1)[0]);
    }
    state.rogueChoices = picks;
  }

  function chooseRogueCard(choiceIdx) {
    if (state.phase !== 'ROGUE') return;
    const card = state.rogueChoices[choiceIdx];
    if (!card) return;
    state.rogueIds.push(card.id);
    if (card.id === 'extraCough' && state.colleagueFavor >= 30) {
      state.coughCharges += 1;
    }
    state.phase = 'PLAYING';
    addTip('构筑强化：' + card.ico + card.name, '#e9d5ff');
    vibrate('light');
  }

  function openDialogueModal(key) {
    state.dialogueDone[key] = true;
    state.activeDialogueKey = key;
    state.phase = 'DIALOGUE';
    state.rawPressing = false;
    syncSlacking();
  }

  function chooseDialogue(choiceIdx) {
    if (state.phase !== 'DIALOGUE') return;
    const dlg = DIALOGUES[state.activeDialogueKey];
    const ch = dlg && dlg.choices[choiceIdx];
    if (!ch) return;
    if (ch.effect === 'c30A') {
      state.colleagueFavor = clamp(state.colleagueFavor + 20, 0, 100);
      state.colleagueBuffMult = Math.max(state.colleagueBuffMult, 1.3);
      addTip('好感 +20！同事区收益 +30%', '#f472b6');
    } else if (ch.effect === 'c30B') {
      state.suspicion = Math.max(0, state.suspicion - 12);
      state.colleagueFavor = clamp(state.colleagueFavor + 8, 0, 100);
      addTip('好搭子望风！怀疑 -12', '#4dff9e');
    } else if (ch.effect === 'c65A') {
      state.colleagueFavor = clamp(state.colleagueFavor + 25, 0, 100);
      state.colleagueBuffMult = 2.0;
      addTip('默契拉满！同事区收益翻倍！', '#ffd166');
    } else if (ch.effect === 'c65B') {
      state.workProgress = clamp(state.workProgress + 8, 0, 100);
      state.banwei = clamp(state.banwei + 12, 0, 100);
      addTip('PPT狂改：工作进度 +8%', '#38bdf8');
    }
    if (state.colleagueFavor >= 30 && !state.coughUnlocked) {
      state.coughUnlocked = true;
      state.coughCharges += 1 + (hasRogue('extraCough') ? 1 : 0);
      addTip('同事好感达标：解锁咳嗽掩护免抓！', '#f472b6');
    }
    state.phase = 'PLAYING';
    updateTasks();
  }

  function dismissFakeEnding() {
    if (state.phase !== 'FAKE_END') return;
    state.salary += 30;
    state.phase = 'PLAYING';
    addTip('骗你的！精神补贴 +¥30 继续上班！', '#4dff9e');
  }

  function dropGossipCard() {
    const avail = GOSSIP_CARDS.filter(c => state.gossipIds.indexOf(c.id) === -1);
    if (avail.length > 0 && state.gossipIds.length < 4) {
      const card = avail[Math.floor(Math.random() * avail.length)];
      state.gossipIds.push(card.id);
      storage.unlockGossip(card.id);
      addTip('获得八卦卡：' + card.ico + card.name, '#fde68a');
      if (card.id === 'topDirt') {
        state.suspicion = Math.max(0, state.suspicion - 25);
        addTip('卷王截图生效：怀疑 -25！', '#4dff9e');
      }
    } else {
      state.salary += 40;
      addTip('茶水间吃瓜奖 +¥40！', '#fde68a');
    }
    state.intelLeft = CONFIG.intelDuration;
    showBanner('🔍 情报满格：已透视老板下一步巡逻路线！', '#0284c7', 3.5);
    updateTasks();
  }

  function triggerAbstractEvent() {
    const pool = ['danmaku', 'reverse', 'fakeEnd', 'clone', 'rewind', 'hajimiArmy'];
    const type = pool[Math.floor(Math.random() * pool.length)];
    state.shakeTime = 0.16;
    if (type === 'danmaku') {
      spawnDanmaku(6);
      showBanner('💬 弹幕刷屏：老吴来了快退退退！', '#7c3aed', 3.4);
    } else if (type === 'reverse') {
      state.reverseLeft = CONFIG.reverseDuration;
      syncSlacking();
      showBanner('🔀 操作反转 8 秒：按住=装忙 / 松手=摸鱼！', '#ea580c', 8.0);
    } else if (type === 'fakeEnd') {
      state.phase = 'FAKE_END';
      state.rawPressing = false;
      syncSlacking();
    } else if (type === 'clone') {
      state.cloneLeft = 7.5;
      state.cloneZone = (state.bossZone + 2) % 4;
      showBanner('👥 老板分身出没！认准带红光扇区的真老板！', '#2563eb', 4.5);
    } else if (type === 'rewind') {
      state.elapsed = Math.max(0, state.elapsed - 4.0);
      state.rewindFlash = 1.6;
      showBanner('⏪ 时间倒流！时钟倒退 4 秒被迫多干会儿！', '#9333ea', 3.8);
      addTip('时间倒流 -4s！', '#c084fc');
    } else if (type === 'hajimiArmy') {
      state.suspicion = Math.max(0, state.suspicion - 15);
      for (let i = 0; i < 7; i++) {
        state.hajimiArmy.push({
          x: -0.1 - i * 0.14,
          y: 0.44 + (i % 3) * 0.08,
          speed: 0.48 + Math.random() * 0.15
        });
      }
      showBanner('🐱 哈基米大军护驾！全员哈气帮降 15 点怀疑！', '#d97706', 3.8);
      spawnDanmaku(4, '哈基米大军出击！！');
    }
  }

  function pickNextBossZone(exclude) {
    const others = [0, 1, 2, 3].filter(z => z !== exclude);
    if (state.bossLearned) {
      let best = 0;
      for (let i = 1; i < 4; i++) if (state.zoneTimes[i] > state.zoneTimes[best]) best = i;
      state.bossFavZone = best;
      if (best !== exclude && Math.random() < 0.72) return best;
    } else if (state.zone !== exclude && Math.random() < 0.42) {
      return state.zone;
    }
    return others[Math.floor(Math.random() * others.length)];
  }

  function registerCatch(lv, reason) {
    if (state.catchCooldown > 0) return;

    // 同事好感咳嗽掩护免抓 1 次
    if (state.coughCharges > 0) {
      state.coughCharges -= 1;
      state.catchCooldown = CONFIG.catchCooldown;
      state.suspicion = Math.max(0, state.suspicion - 18);
      showBanner('🗣️ 同事咳嗽打掩护：“老板我在请教表格！”（免抓1次）', '#db2777', 3.8);
      addTip('同事咳嗽掩护成功！', '#f472b6');
      vibrate('medium');
      return;
    }

    // 八卦卡「神秘护身符」30% 假装没看见
    if (hasGossip('hrAlt') && Math.random() < 0.30) {
      state.catchCooldown = CONFIG.catchCooldown;
      addTip('🕶️ 老板假装没看见你！', '#4dff9e');
      return;
    }

    state.caughtCount += 1;
    state.catchCooldown = CONFIG.catchCooldown;
    state.cryingLeft = 1.8;
    state.shakeTime = 0.28;
    state.slackStreak = 0;
    state.comboTier = 1;
    vibrate('heavy');

    if (state.zone === 3) {
      bustRestPocket('休息区被当场抓包！');
    } else {
      showBanner('🚨 ' + (reason || '被老板抓包！') + '（已抓 ' + state.caughtCount + '/' + CONFIG.maxCaughtStrikes + ' 次）', '#dc2626', 3.2);
      addTip('被抓 ' + state.caughtCount + '/3！已老实求放过', '#ff4757');
    }

    if (state.caughtCount >= CONFIG.maxCaughtStrikes) {
      finishRun(false);
    } else {
      state.suspicion = Math.min(82, state.suspicion * 0.65);
    }
  }

  function startLevel(idx) {
    state.levelIdx = clamp(idx, 0, LEVELS.length - 1);
    const lv = LEVELS[state.levelIdx];
    state.phase = 'PLAYING';
    state.elapsed = 0;
    state.zone = 0;
    state.zoneVisualX = 0;
    state.zoneTimes = [0, 0, 0, 0];
    state.visitedZones = [true, false, false, false];
    state.hopAnim = 0;

    state.suspicion = 0;
    state.banwei = 0;
    state.maxBanwei = 0;
    state.workProgress = 0;
    state.salary = 0;
    state.pocketCash = 0;
    state.extractedTotal = 0;
    state.caughtCount = 0;
    state.catchCooldown = 0;
    state.wantedStars = 0;

    state.fishCount = 0;
    state.fishStock = 0;
    state.fishEvoLv = 1;
    state.evoFlash = 0;

    state.colleagueFavor = upLv('espresso') * 6;
    state.colleagueBuffMult = 1.0;
    state.coughCharges = 0;
    state.coughUnlocked = false;
    state.dialogueDone = { 30: false, 65: false };

    state.gossipGauge = 0;
    state.gossipIds = [];
    state.intelLeft = 0;
    state.restAlert = 0;

    state.rogueIds = [];
    state.rogueMilestones = [false, false];
    state.rogueChoices = [];

    // 抽今日规则 + 3 个随机今日任务
    state.dailyRule = DAILY_RULES[Math.floor(Math.random() * DAILY_RULES.length)];
    const tPool = TASKS.slice();
    state.tasks = [];
    for (let i = 0; i < 3; i++) {
      const picked = tPool.splice(Math.floor(Math.random() * tPool.length), 1)[0];
      state.tasks.push({
        id: picked.id,
        label: picked.label,
        target: picked.target,
        reward: picked.reward,
        cur: picked.id === 'visit4' ? 1 : 0,
        done: false
      });
    }
    state.dodgedStares = 0;

    state.feverGauge = 0;
    state.feverLeft = 0;
    state.comboTier = 1;
    state.slackStreak = 0;

    state.bossState = 'BACK';
    state.bossZone = 1;
    state.bossNextZone = 0;
    state.bossX = 1;
    state.bossTimer = 3.2;
    state.bossLearned = false;
    state.bossFavZone = 0;
    state.bossStareHandled = false;
    state.bossDodgedThisStare = false;

    state.eventTimer = randRange(lv.eventInterval[0] * 0.7, lv.eventInterval[0]);
    state.reverseLeft = 0;
    state.cloneLeft = 0;
    state.rewindFlash = 0;
    state.hajimiArmy = [];
    state.danmaku = [];
    state.floatTips = [];
    state.rawPressing = false;
    state.isSlacking = false;
    state.fishTimer = 0;
    state.quoteTimer = 0;
    state.shakeTime = 0;
    state.cryingLeft = 0;
    state.badgeRunProgress = 0;
    state.scoreSaved = false;
    state.playerName = storage.get().lastName || '吗喽本喽';

    showBanner('🎴 今日规则【' + state.dailyRule.title + '】：' + state.dailyRule.desc, '#0d9488', 4.5);
    addTip('第' + lv.id + '关：' + lv.name, '#4dff9e');
  }

  function finishRun(won) {
    if (state.phase === 'RESULT') return;
    if (won && state.pocketCash >= 1) bankPocketCash('18:00 压哨存入');

    const lv = LEVELS[state.levelIdx];
    state.won = !!won;
    state.phase = 'RESULT';
    state.rawPressing = false;
    syncSlacking();

    let stars = 0;
    if (won) {
      stars = 1;
      if (state.salary >= lv.target) stars = 2;
      if (state.salary >= lv.target * 1.35) stars = 3;
    }
    state.stars = stars;
    const tasksDone = state.tasks.filter(t => t.done).length;
    state.pointsEarned = Math.max(8, Math.floor(state.salary / 22) + tasksDone * 18 + (won ? 25 : 6));
    state.titleInfo = computeTitle(won, state.zoneTimes, state.salary, lv.target);
    state.playerName = storage.get().lastName || '吗喽本喽';
    state.scoreSaved = false;

    storage.addPoints(state.pointsEarned);
    storage.recordLevel(lv.id, stars, won);
    vibrate(won ? 'medium' : 'heavy');
  }

  function saveResultToLeaderboard(customName) {
    const finalName = storage.saveScore(customName || state.playerName, state.salary, state.titleInfo ? state.titleInfo.title : '摸鱼达人');
    state.playerName = finalName;
    state.scoreSaved = true;
    addTip('🏆 ' + finalName + ' 已保存上榜！', '#ffd166');
    return finalName;
  }

  function cycleQuickName() {
    state.quickNameIdx = (state.quickNameIdx + 1) % QUICK_NAMES.length;
    state.playerName = QUICK_NAMES[state.quickNameIdx];
    storage.setName(state.playerName);
    return state.playerName;
  }

  function shareCurrentRun() {
    const title = state.titleInfo
      ? '我在《打工人摸鱼大作战》斩获 ¥' + Math.floor(state.salary) + '，荣获【' + state.titleInfo.title + '】，你能撑到 18:00 吗？'
      : '《打工人摸鱼大作战》按住摸鱼松手装忙，快来一起撑到 18:00 下班！';
    try {
      if (wxApi && typeof wxApi.shareAppMessage === 'function') {
        wxApi.shareAppMessage({ title: title });
        return title;
      }
    } catch (e) {}
    return title;
  }

  function updatePlaying(dt) {
    const lv = LEVELS[state.levelIdx];
    state.elapsed += dt;
    const progress = clamp(state.elapsed / lv.duration, 0, 1);

    // 工作进度条：自然随时间推进至 18:00，装忙略微提速
    state.workProgress = clamp(progress * 100 + (state.isSlacking ? 0 : 1.2), 0, 100);
    if (state.elapsed >= lv.duration) {
      finishRun(true);
      return;
    }

    // 最后 10 秒：长腿工牌起跑冲刺
    const remainSec = lv.duration - state.elapsed;
    if (remainSec <= 10) {
      state.badgeRunProgress = clamp((10 - remainSec) / 10, 0, 1);
    } else {
      state.badgeRunProgress = 0;
    }

    // 30% & 65% 触发肉鸽构筑三选一
    if (!state.rogueMilestones[0] && progress >= 0.30) {
      state.rogueMilestones[0] = true;
      openRogueModal(0);
      return;
    }
    if (!state.rogueMilestones[1] && progress >= 0.65) {
      state.rogueMilestones[1] = true;
      openRogueModal(1);
      return;
    }

    // 过半局：老板启动「记忆反制」学习最常躲的区域
    if (!state.bossLearned && progress >= 0.50) {
      state.bossLearned = true;
      let fav = 0;
      for (let i = 1; i < 4; i++) if (state.zoneTimes[i] > state.zoneTimes[fav]) fav = i;
      state.bossFavZone = fav;
      const taunts = [
        '🧠 老板记住你了：“盯死你这只工位显示器头！”',
        '🧠 老板记住你了：“老找同事唠嗑？拆分一下颗粒度！”',
        '🧠 老板记住你了：“天天茶水间，水都被你喝光了！”',
        '🧠 老板记住你了：“最爱躲休息区是吧？重点巡查！”'
      ];
      showBanner(taunts[fav], '#be123c', 4.6);
    }

    // 计时器衰减
    if (state.catchCooldown > 0) state.catchCooldown = Math.max(0, state.catchCooldown - dt);
    if (state.reverseLeft > 0) {
      state.reverseLeft = Math.max(0, state.reverseLeft - dt);
      if (state.reverseLeft === 0) syncSlacking();
    }
    if (state.cloneLeft > 0) state.cloneLeft = Math.max(0, state.cloneLeft - dt);
    if (state.rewindFlash > 0) state.rewindFlash = Math.max(0, state.rewindFlash - dt);
    if (state.intelLeft > 0) state.intelLeft = Math.max(0, state.intelLeft - dt);
    if (state.feverLeft > 0) state.feverLeft = Math.max(0, state.feverLeft - dt);
    if (state.cryingLeft > 0) state.cryingLeft = Math.max(0, state.cryingLeft - dt);
    if (state.evoFlash > 0) state.evoFlash = Math.max(0, state.evoFlash - dt);

    if (hasGossip('officeBuddy') && state.colleagueFavor < 100) {
      state.colleagueFavor = clamp(state.colleagueFavor + dt * 1.0, 0, 100);
    }
    if (state.zone !== 3 && state.restAlert > 0) {
      state.restAlert = Math.max(0, state.restAlert - CONFIG.restAlertCool * dt);
    }

    // 抽象事件定时器
    state.eventTimer -= dt;
    if (state.eventTimer <= 0) {
      state.eventTimer = randRange(lv.eventInterval[0], lv.eventInterval[1]);
      triggerAbstractEvent();
      if (state.phase !== 'PLAYING') return;
    }

    // ---------- 老板 4 状态 AI：BACK -> WARN -> FAKEOUT / STARE -> BACK ----------
    const bossSpd = lv.bossSpeed * (hasGossip('acRemote') ? 0.85 : 1) * (state.dailyRule.bossMult || 1) * (1 + state.wantedStars * 0.08);
    const warnDur = lv.warnTime + (hasRogue('gossipRadar') ? 0.6 : 0) + (hasGossip('pptWig') ? 0.7 : 0);

    state.bossX += (state.bossZone - state.bossX) * Math.min(1, dt * 3.8 * bossSpd);
    state.bossTimer -= dt;

    if (state.bossState === 'BACK') {
      if (state.bossTimer <= 0) {
        state.bossState = 'WARN';
        state.bossTimer = warnDur;
        state.bossStareHandled = false;
        state.bossDodgedThisStare = false;
        if (state.bossZone === state.zone) {
          addTip('那个那个那个…老板来了！', '#ff6b81');
          vibrate('light');
        }
      }
    } else if (state.bossState === 'WARN') {
      if (state.bossTimer <= 0) {
        if (Math.random() < lv.fakeoutChance) {
          state.bossState = 'FAKEOUT';
          state.bossTimer = 1.25;
          if (state.bossZone === state.zone) addTip('假动作！虚惊一场！', '#38bdf8');
        } else {
          state.bossState = 'STARE';
          state.bossTimer = lv.stareTime;
        }
      }
    } else if (state.bossState === 'FAKEOUT') {
      if (state.bossTimer <= 0) {
        state.bossState = 'BACK';
        state.bossZone = state.bossNextZone;
        state.bossNextZone = pickNextBossZone(state.bossZone);
        state.bossTimer = randRange(2.4, 3.8) / bossSpd;
      }
    } else if (state.bossState === 'STARE') {
      if (state.bossTimer <= 0) {
        if (lv.id === 2 && hasGossip('pieGuokui')) {
          state.salary += 45;
          addTip('🫓 画饼转锅盔 +¥45！', '#4dff9e');
        }
        state.bossState = 'BACK';
        state.bossZone = state.bossNextZone;
        state.bossNextZone = pickNextBossZone(state.bossZone);
        state.bossTimer = randRange(2.6, 4.2) / bossSpd;
      }
    }

    const bossHere = state.bossZone === state.zone;
    const globalMult = (1 + upLv('fishBag') * 0.10)
      * (state.dailyRule.salaryMult || 1)
      * (hasRogue('laowuAura') ? (1 + (state.fishEvoLv - 1) * 0.08) : 1)
      * (state.feverLeft > 0 ? 2.0 : 1.0);
    const suspDef = (hasRogue('thickFace') ? 0.75 : 1) * Math.max(0.5, 1 - upLv('thickSkin') * 0.08);

    // ---------- 核心交互：按住摸鱼 vs 松手装忙 ----------
    if (state.isSlacking) {
      state.zoneTimes[state.zone] += dt;
      state.slackStreak += dt;
      state.comboTier = state.slackStreak > 10 ? 3 : (state.slackStreak > 4.5 ? 2 : 1);
      const mult = (1 + (state.comboTier - 1) * 0.3) * globalMult;

      if (state.feverLeft <= 0) {
        state.feverGauge = clamp(state.feverGauge + dt * 8.5, 0, 100);
        if (state.feverGauge >= 100) {
          state.feverGauge = 0;
          state.feverLeft = CONFIG.feverDuration * (hasRogue('metronome') ? 1.5 : 1);
          showBanner('🔥 MAX 狂热：全办公室一起摆烂（收益 ×2）！', '#ea580c', 3.5);
          spawnDanmaku(5, '全员摆烂 Fever ×2！！');
        }
      }

      if (state.zone === 0) {
        const evoMult = 1 + (state.fishEvoLv - 1) * 0.10;
        const gazeMult = hasRogue('laowuGaze') ? 1.35 : 1.0;
        state.salary += CONFIG.deskRate * mult * evoMult * gazeMult * dt;
        state.banwei = Math.max(0, state.banwei - CONFIG.banweiDropSlack * dt);
        const fInt = CONFIG.fishInterval * (hasRogue('laowuGaze') ? 0.72 : 1);
        state.fishTimer += dt;
        if (state.fishTimer >= fInt) {
          state.fishTimer -= fInt;
          state.fishCount += 1;
          state.fishStock += 1;
          if (hasRogue('fishMagnet') && Math.random() < 0.18) {
            const bonus = Math.round(18 * mult);
            state.salary += bonus;
            addTip('🧲 鱼干暴击 +¥' + bonus, '#ffd166');
          }
        }
      } else if (state.zone === 1) {
        const favRate = 12.0 * (hasRogue('coffeeBond') ? 1.5 : 1) * (1 + upLv('espresso') * 0.15);
        state.colleagueFavor = clamp(state.colleagueFavor + favRate * dt, 0, 100);
        state.salary += CONFIG.colleagueRate * mult * state.colleagueBuffMult * dt;
        state.banwei = Math.max(0, state.banwei - CONFIG.banweiDropColleague * dt);
        if (state.colleagueFavor >= 30 && !state.coughUnlocked) {
          state.coughUnlocked = true;
          state.coughCharges += 1 + (hasRogue('extraCough') ? 1 : 0);
          addTip('🤝 同事好感达标：解锁咳嗽掩护！', '#f472b6');
        }
        if (state.colleagueFavor >= 30 && !state.dialogueDone[30]) { openDialogueModal(30); return; }
        if (state.colleagueFavor >= 65 && !state.dialogueDone[65]) { openDialogueModal(65); return; }
      } else if (state.zone === 2) {
        state.salary += CONFIG.pantryRate * mult * dt;
        state.banwei = Math.max(0, state.banwei - CONFIG.banweiDropSlack * dt);
        const gRate = 16.5 * (hasRogue('gossipRadar') ? 1.4 : 1) * (1 + upLv('espresso') * 0.15) * (state.dailyRule.gossipMult || 1);
        state.gossipGauge += gRate * dt;
        state.quoteTimer -= dt;
        if (state.quoteTimer <= 0) {
          state.quoteTimer = 2.0;
          if (hasGossip('teaMaster')) {
            state.salary += 30;
            addTip('🍵 茶水间吃瓜奖 +¥30', '#fde68a');
          } else {
            addTip('☕ 听说老吴今天又准备画大饼', '#fde68a');
          }
        }
        if (state.gossipGauge >= 100) {
          state.gossipGauge = 0;
          dropGossipCard();
        }
      } else if (state.zone === 3) {
        // 休息区：收益最高，但先进 pocketCash！
        const vipMult = hasRogue('restVip') ? 1.65 : 1.0;
        state.pocketCash += CONFIG.restRate * mult * vipMult * dt;
        state.banwei = Math.max(0, state.banwei - CONFIG.banweiDropSlack * dt);
        const alertMult = (hasRogue('restVip') ? 1.15 : 1)
          * (hasGossip('sofaCoupon') ? 0.5 : 1)
          * Math.max(0.4, 1 - upLv('sofaPad') * 0.10)
          * (state.dailyRule.restAlertMult || 1);
        state.restAlert += CONFIG.restAlertRise * alertMult * dt;
        if (state.restAlert >= 100) {
          bustRestPocket('休息区摸太久引来老板巡查！');
          registerCatch(lv, '休息区暴露被抓！');
          if (state.phase !== 'PLAYING') return;
        }
      }

      // 老板在本区域时的判定
      if (bossHere && state.bossState === 'STARE') {
        state.suspicion = clamp(state.suspicion + CONFIG.suspicionRiseStare * suspDef * dt, 0, 100);
        if (!state.bossStareHandled) {
          state.bossStareHandled = true;
          registerCatch(lv, '在【' + ZONES[state.zone].name + '】摸鱼被当场抓包！');
          if (state.phase !== 'PLAYING') return;
        }
      } else if (bossHere && state.bossState === 'WARN') {
        const warnMult = hasRogue('privacyFilm') ? 0.65 : 1;
        state.suspicion = clamp(state.suspicion + CONFIG.suspicionRiseNear * warnMult * suspDef * dt, 0, 100);
      }
    } else {
      // 松手装忙：降低老板怀疑值，上升班味浓度
      state.slackStreak = 0;
      state.comboTier = 1;
      state.banwei = clamp(state.banwei + CONFIG.banweiRiseBusy * dt, 0, 100);
      state.maxBanwei = Math.max(state.maxBanwei, state.banwei);
      state.suspicion = Math.max(0, state.suspicion - CONFIG.suspicionDropBusy * (bossHere ? 1.3 : 1) * dt);

      if (hasRogue('dualScreen')) {
        state.salary += CONFIG.deskRate * 0.25 * globalMult * dt;
      }
      if (bossHere && state.bossState === 'STARE' && !state.bossDodgedThisStare) {
        state.bossDodgedThisStare = true;
        state.dodgedStares += 1;
        addTip('✅ 老板盯人下完美装忙！', '#4dff9e');
      }
    }

    // 怀疑值满 100% 记 1 次被抓惩罚
    if (state.suspicion >= 100) {
      state.suspicion = 55;
      registerCatch(lv, '怀疑值爆表！');
      if (state.phase !== 'PLAYING') return;
    }

    state.wantedStars = state.suspicion >= 90 ? 4 : Math.min(3, Math.floor(state.suspicion / 25));
    updateTasks();
  }

  function step(dt) {
    const safeDt = clamp(dt, 0.001, 0.05);
    state.totalTime += safeDt;

    // 视觉插值与飘字更新
    state.zoneVisualX += (state.zone - state.zoneVisualX) * Math.min(1, safeDt * 7.5);
    if (state.hopAnim > 0) state.hopAnim = Math.max(0, state.hopAnim - safeDt * 3.8);
    if (state.shakeTime > 0) state.shakeTime = Math.max(0, state.shakeTime - safeDt);
    if (state.bannerLeft > 0) state.bannerLeft = Math.max(0, state.bannerLeft - safeDt);

    for (let i = state.floatTips.length - 1; i >= 0; i--) {
      const tip = state.floatTips[i];
      tip.life -= safeDt;
      tip.y -= safeDt * 0.075;
      if (tip.life <= 0) state.floatTips.splice(i, 1);
    }
    for (let i = state.danmaku.length - 1; i >= 0; i--) {
      const dm = state.danmaku[i];
      dm.x -= dm.speed * safeDt;
      if (dm.x < -0.6) state.danmaku.splice(i, 1);
    }
    for (let i = state.hajimiArmy.length - 1; i >= 0; i--) {
      const cat = state.hajimiArmy[i];
      cat.x += cat.speed * safeDt;
      if (cat.x > 1.2) state.hajimiArmy.splice(i, 1);
    }

    if (state.phase === 'PLAYING') {
      updatePlaying(safeDt);
    } else if (state.phase === 'MENU') {
      state.bossX = 1.5 + Math.sin(state.totalTime * 0.6) * 1.4;
    }
    if (cb.onStep) cb.onStep(state);
  }

  return {
    state,
    storage,
    startLevel,
    step,
    setPressing,
    switchZone,
    feedFishEvolution,
    chooseRogueCard,
    chooseDialogue,
    dismissFakeEnding,
    saveResultToLeaderboard,
    cycleQuickName,
    shareCurrentRun,
    finishRun,
    hasRogue,
    hasGossip,
    upLv
  };
}

module.exports = { createGameEngine, computeTitle };
