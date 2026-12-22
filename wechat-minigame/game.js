'use strict';

// 《打工人摸鱼大作战》微信小游戏入口
// 纯 Canvas 2D + 微信原生小游戏接口实现，零网页依赖
const { createStorage } = require('./src/storage');
const { createGameEngine } = require('./src/engine');
const { createRenderer } = require('./src/renderer');

function bootMiniGame(wxApi, rafFn) {
  const api = wxApi || wx;
  const raf = rafFn !== undefined ? rafFn : (typeof requestAnimationFrame === 'function' ? requestAnimationFrame : null);

  // 1. 获取屏幕信息、刘海屏安全区与右上角微信胶囊位置
  const sys = api.getSystemInfoSync();
  const dpr = Math.min(sys.pixelRatio || 2, 2);
  const width = sys.windowWidth || 375;
  const height = sys.windowHeight || 667;
  const safeArea = sys.safeArea || { top: 24, bottom: height };
  let menuRect = { top: safeArea.top + 4, bottom: safeArea.top + 36, left: width - 98 };
  try {
    if (typeof api.getMenuButtonBoundingClientRect === 'function') {
      const r = api.getMenuButtonBoundingClientRect();
      if (r && r.width > 0) menuRect = r;
    }
  } catch (e) {}

  const layout = {
    width: width,
    height: height,
    dpr: dpr,
    safeTop: Math.max(12, safeArea.top || 20),
    safeBottom: Math.max(12, height - (safeArea.bottom || height)),
    capsuleLeft: menuRect.left || (width - 98),
    capsuleBottom: menuRect.bottom || (safeArea.top + 36)
  };

  // 2. 创建微信主屏 Canvas（物理像素缩放，保证高清不模糊）
  const canvas = api.createCanvas();
  canvas.width = Math.floor(width * dpr);
  canvas.height = Math.floor(height * dpr);
  const ctx = canvas.getContext('2d');
  if (ctx && typeof ctx.scale === 'function') {
    ctx.scale(dpr, dpr);
  }

  // 3. 初始化本地存档、游戏核心状态机、纯 Canvas 渲染器
  const storage = createStorage(api);
  const engine = createGameEngine(storage, api);
  const renderer = createRenderer(canvas, layout);

  // 4. 开启右上角分享菜单与被动分享回调
  try {
    if (typeof api.showShareMenu === 'function') {
      api.showShareMenu({ withShareTicket: false, menus: ['shareAppMessage', 'shareTimeline'] });
    }
    if (typeof api.onShareAppMessage === 'function') {
      api.onShareAppMessage(function () {
        const s = engine.state;
        return {
          title: s.titleInfo
            ? '我在《打工人摸鱼大作战》赚到 ¥' + Math.floor(s.salary) + '（' + s.titleInfo.title + '），来挑战！'
            : '《打工人摸鱼大作战》按住摸鱼松手装忙，你能撑到 18:00 吗？'
        };
      });
    }
  } catch (e) {}

  // 5. 微信原生键盘输入花名（结算留名 & 排行榜改名）
  let keyboardActive = false;
  function openNameKeyboard() {
    if (typeof api.showKeyboard === 'function') {
      keyboardActive = true;
      try {
        api.showKeyboard({
          defaultValue: engine.state.playerName || '吗喽本喽',
          maxLength: 10,
          multiple: false,
          confirmHold: false,
          confirmType: 'done'
        });
      } catch (e) {
        keyboardActive = false;
        engine.cycleQuickName();
      }
    } else {
      engine.cycleQuickName();
    }
  }

  function applyTypedName(res) {
    if (!keyboardActive) return;
    keyboardActive = false;
    const val = (res && typeof res.value === 'string') ? res.value.trim() : '';
    if (val) {
      engine.state.playerName = storage.setName(val);
    }
    try {
      if (typeof api.hideKeyboard === 'function') api.hideKeyboard();
    } catch (e) {}
  }

  try {
    if (typeof api.onKeyboardConfirm === 'function') api.onKeyboardConfirm(applyTypedName);
    if (typeof api.onKeyboardComplete === 'function') api.onKeyboardComplete(applyTypedName);
  } catch (e) {}

  // 6. 统一触控事件分发（wx.onTouchStart / onTouchMove / onTouchEnd / onTouchCancel）
  let holdingAction = false;

  function handleButtonHit(hit) {
    const s = engine.state;
    if (hit.id === 'startGame') { engine.startLevel(s.levelIdx); return true; }
    if (hit.id === 'openLevels') { s.returnPhase = s.phase; s.phase = 'LEVELS'; return true; }
    if (hit.id === 'openShop') { s.returnPhase = s.phase; s.phase = 'SHOP'; return true; }
    if (hit.id === 'openCodex') { s.returnPhase = s.phase; s.phase = 'CODEX'; return true; }
    if (hit.id === 'openRank') { s.returnPhase = s.phase; s.phase = 'RANK'; return true; }
    if (hit.id === 'closeModal') { s.phase = s.returnPhase || 'MENU'; return true; }
    if (hit.id === 'pickLevel') { engine.startLevel(hit.data); return true; }
    if (hit.id === 'buyUp') { storage.buyUpgrade(hit.data); return true; }
    if (hit.id === 'pause') { s.phase = 'PAUSED'; engine.setPressing(false); return true; }
    if (hit.id === 'resume') { s.phase = 'PLAYING'; return true; }
    if (hit.id === 'restart') { engine.startLevel(s.levelIdx); return true; }
    if (hit.id === 'nextLevel') { engine.startLevel(s.levelIdx + 1); return true; }
    if (hit.id === 'toMenu') { s.phase = 'MENU'; engine.setPressing(false); return true; }
    if (hit.id === 'zone') { engine.switchZone(hit.data); return true; }
    if (hit.id === 'feedEvo') { engine.feedFishEvolution(); return true; }
    if (hit.id === 'extract') { engine.switchZone(0); return true; }
    if (hit.id === 'pickRogue') { engine.chooseRogueCard(hit.data); return true; }
    if (hit.id === 'pickDialogue') { engine.chooseDialogue(hit.data); return true; }
    if (hit.id === 'dismissFake') { engine.dismissFakeEnding(); return true; }
    if (hit.id === 'editName') { openNameKeyboard(); return true; }
    if (hit.id === 'saveRank') { engine.saveResultToLeaderboard(s.playerName); return true; }
    if (hit.id === 'shareRun') { engine.shareCurrentRun(); return true; }
    return false;
  }

  api.onTouchStart(function (e) {
    const touch = (e && e.touches && e.touches[0]) || (e && e.changedTouches && e.changedTouches[0]);
    if (!touch) return;
    const x = touch.clientX;
    const y = touch.clientY;
    const hit = renderer.hitTest(x, y);

    if (hit && hit.id !== 'action') {
      handleButtonHit(hit);
      return;
    }
    if (engine.state.phase === 'PLAYING') {
      holdingAction = true;
      engine.setPressing(true);
    }
  });

  if (typeof api.onTouchMove === 'function') {
    api.onTouchMove(function (e) {
      if (engine.state.phase !== 'PLAYING' || !holdingAction) return;
      const touch = e && e.touches && e.touches[0];
      if (!touch) return;
      // 保持长按摸鱼流畅响应
      engine.setPressing(true);
    });
  }

  function releaseTouch() {
    if (holdingAction) {
      holdingAction = false;
      engine.setPressing(false);
    }
  }
  api.onTouchEnd(releaseTouch);
  if (typeof api.onTouchCancel === 'function') api.onTouchCancel(releaseTouch);

  // 切后台自动暂停，保护玩家不被白白抓包
  if (typeof api.onHide === 'function') {
    api.onHide(function () {
      if (engine.state.phase === 'PLAYING') {
        engine.state.phase = 'PAUSED';
        engine.setPressing(false);
      }
    });
  }

  // 7. 主循环（60fps 平滑渲染）
  let lastNow = Date.now();
  function tick(dtOverride) {
    const now = Date.now();
    const dt = typeof dtOverride === 'number' ? dtOverride : Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
    lastNow = now;
    engine.step(dt);
    renderer.render(engine.state, storage);
  }

  function loop() {
    tick();
    raf(loop);
  }

  // 立刻首帧渲染并启动循环
  renderer.render(engine.state, storage);
  if (rafFn !== null) {
    raf(loop);
  }

  return { engine: engine, storage: storage, renderer: renderer, layout: layout, tick: tick };
}

// 微信真机与开发者工具直接运行时自动启动；Node 无头测试时可导入 bootMiniGame
if (typeof wx !== 'undefined' && typeof wx.createCanvas === 'function') {
  bootMiniGame(wx, requestAnimationFrame);
}

module.exports = { bootMiniGame };
