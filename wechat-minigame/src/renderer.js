'use strict';

const {
  CONFIG, ZONES, LEVELS, ROGUE_CARDS, GOSSIP_CARDS,
  DIALOGUES, FISH_EVOS, UPGRADES
} = require('./config');

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function fillRoundRect(ctx, x, y, w, h, r, fill, stroke, lineWidth) {
  roundRectPath(ctx, x, y, w, h, r);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth || 1.5;
    ctx.stroke();
  }
}

function drawTextEllipsis(ctx, text, x, y, maxW) {
  let s = String(text || '');
  if (ctx.measureText(s).width <= maxW) {
    ctx.fillText(s, x, y);
    return;
  }
  while (s.length > 1 && ctx.measureText(s + '…').width > maxW) {
    s = s.slice(0, -1);
  }
  ctx.fillText(s + '…', x, y);
}

function createRenderer(canvas, layout) {
  const ctx = canvas.getContext('2d');
  let hitRects = [];

  function addHit(id, x, y, w, h, data) {
    hitRects.push({ id: id, x: x, y: y, w: w, h: h, data: data });
  }

  function hitTest(px, py) {
    for (let i = hitRects.length - 1; i >= 0; i--) {
      const r = hitRects[i];
      if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) {
        return r;
      }
    }
    return null;
  }

  // ==================== 场景背景与氛围天气 ====================
  function drawSceneBackdrop(state, lv, W, H, stageTop, stageH) {
    const th = lv.theme;
    const t = state.totalTime;
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, th.bgTop);
    bgGrad.addColorStop(0.65, th.bgBot);
    bgGrad.addColorStop(1, '#101622');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // 墙面与地板微缩切面
    const floorY = stageTop + stageH * 0.56;
    fillRoundRect(ctx, 14, stageTop + 8, W - 28, stageH - 14, 22, th.wall, 'rgba(255,255,255,0.12)', 1.5);

    // 地板格纹
    ctx.save();
    roundRectPath(ctx, 14, floorY, W - 28, stageTop + stageH - 6 - floorY, 18);
    ctx.clip();
    ctx.fillStyle = '#252f42';
    ctx.fillRect(14, floorY, W - 28, stageH);
    const tile = 32;
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    for (let x = 14; x < W - 14; x += tile) {
      ctx.beginPath(); ctx.moveTo(x, floorY); ctx.lineTo(x, stageTop + stageH); ctx.stroke();
    }
    for (let y = floorY; y < stageTop + stageH; y += tile) {
      ctx.beginPath(); ctx.moveTo(14, y); ctx.lineTo(W - 14, y); ctx.stroke();
    }
    // 过道地毯
    ctx.fillStyle = 'rgba(15,23,42,0.45)';
    ctx.fillRect(14, floorY + 2, W - 28, 36);
    ctx.restore();

    // 墙面标语海报
    fillRoundRect(ctx, 28, stageTop + 22, 86, 54, 8, '#f8f2e4', '#dc2626', 2);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(34, stageTop + 27, 74, 15);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('奋斗者之家', 71, stageTop + 38);
    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText('996 福报', 71, stageTop + 58);
    ctx.fillStyle = '#64748b';
    ctx.font = '9px sans-serif';
    ctx.fillText('OKR 200%', 71, stageTop + 70);

    // 主题天气粒子
    ctx.save();
    for (let i = 0; i < 18; i++) {
      const px = ((i * 59 + t * (th.weather === 'rain' ? 18 : 22)) % (W - 40)) + 20;
      const py = stageTop + 16 + ((i * 37 + t * (th.weather === 'rain' ? 160 : 35)) % (stageH - 36));
      if (th.weather === 'rain') {
        ctx.strokeStyle = 'rgba(147,197,253,0.45)';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px - 3, py + 12); ctx.stroke();
      } else {
        ctx.fillStyle = th.accent;
        ctx.globalAlpha = 0.28 + Math.sin(t * 3 + i) * 0.14;
        ctx.beginPath(); ctx.arc(px, py, 3 + (i % 3), 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();

    // 班味绿雾浓度叠层
    if (state.banwei > 25) {
      const alpha = ((state.banwei - 25) / 75) * 0.32;
      ctx.fillStyle = 'rgba(34, 197, 94, ' + alpha.toFixed(3) + ')';
      fillRoundRect(ctx, 14, stageTop + 8, W - 28, stageH - 14, 22, ctx.fillStyle);
    }
    return floorY;
  }

  // ==================== 老板（4状态 + 警戒扇区 + 老板分身） ====================
  function drawBoss(state, lv, W, floorY) {
    const t = state.totalTime;
    const bossHere = state.bossZone === state.zone;
    const relX = state.bossX - state.zoneVisualX;
    const bx = W * 0.5 + relX * (W * 0.55);
    const by = floorY + 8;

    // 老板分身（抽象事件）
    if (state.cloneLeft > 0) {
      const cx = W * 0.5 + (state.cloneZone - state.zoneVisualX) * (W * 0.55);
      if (cx > 0 && cx < W) {
        ctx.save();
        ctx.globalAlpha = 0.45;
        fillRoundRect(ctx, cx - 22, by - 64, 44, 54, 10, '#06b6d4', '#a5f3fc', 2);
        fillRoundRect(ctx, cx - 18, by - 96, 36, 32, 8, '#38bdf8');
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('分身', cx, by - 102);
        ctx.restore();
      }
    }

    // 真实老板警戒红光扇区（绝不参与发疯变形，永远醒目！）
    if (bossHere && (state.bossState === 'WARN' || state.bossState === 'STARE')) {
      const pulse = state.bossState === 'STARE' ? (0.85 + Math.sin(t * 20) * 0.15) : 0.65;
      const coneW = state.bossState === 'STARE' ? W * 0.42 : W * 0.28;
      const coneH = state.bossState === 'STARE' ? 165 : 115;
      const grad = ctx.createLinearGradient(bx, by, bx, by + coneH);
      grad.addColorStop(0, 'rgba(255, 38, 68, ' + (0.62 * pulse).toFixed(2) + ')');
      grad.addColorStop(1, 'rgba(255, 38, 68, 0.04)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(bx, by - 4);
      ctx.lineTo(bx - coneW, by + coneH);
      ctx.lineTo(bx + coneW, by + coneH);
      ctx.closePath();
      ctx.fill();
    }

    if (bx < -40 || bx > W + 40) return;

    const bob = Math.abs(Math.sin(t * 6)) * 4;
    ctx.save();
    ctx.translate(bx, by - bob);

    // 脚底软阴影
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.beginPath(); ctx.ellipse(0, 6, 28, 9, 0, 0, Math.PI * 2); ctx.fill();

    // 老板西装身体（随关卡切换特色色）
    const suitCols = ['#1e293b', '#451a03', '#1d4ed8', '#9333ea', '#0284c7', '#18181b'];
    fillRoundRect(ctx, -24, -60, 48, 60, 12, suitCols[lv.id - 1] || '#1e293b', 'rgba(255,255,255,0.2)', 1.5);
    // 红领带
    if (state.bossState !== 'BACK') {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath(); ctx.moveTo(-4, -52); ctx.lineTo(4, -52); ctx.lineTo(0, -24); ctx.closePath(); ctx.fill();
    }
    // 老板方头
    fillRoundRect(ctx, -22, -98, 44, 38, 9, state.bossState === 'BACK' ? '#27272a' : '#f1c29b', '#111827', 1.5);
    if (state.bossState !== 'BACK') {
      // 眼镜 + 眼神
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 2;
      ctx.strokeRect(-16, -86, 13, 9);
      ctx.strokeRect(3, -86, 13, 9);
      ctx.fillStyle = state.bossState === 'STARE' ? '#dc2626' : '#111827';
      ctx.beginPath(); ctx.arc(-9, -81, 2.5, 0, Math.PI * 2); ctx.arc(9, -81, 2.5, 0, Math.PI * 2); ctx.fill();
    }

    // 状态气泡
    let bubble = '';
    let bCol = '#334155';
    if (state.bossState === 'WARN') { bubble = '那个那个那个…老板来了!'; bCol = '#ea580c'; }
    else if (state.bossState === 'STARE') { bubble = '🚨 死亡凝视中！'; bCol = '#dc2626'; }
    else if (state.bossState === 'FAKEOUT') { bubble = '😏 假动作，算你老实'; bCol = '#0284c7'; }
    else if (state.intelLeft > 0) { bubble = '🔍 下站：' + ZONES[state.bossNextZone].name; bCol = '#0284c7'; }
    if (bubble) {
      ctx.font = 'bold 11px sans-serif';
      const tw = ctx.measureText(bubble).width + 18;
      fillRoundRect(ctx, -tw * 0.5, -126, tw, 22, 11, bCol, '#fff', 1.2);
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.fillText(bubble, 0, -111);
    }
    ctx.restore();
  }

  // ==================== 四大区域场景道具 ====================
  function drawZoneProps(state, W, floorY) {
    const t = state.totalTime;
    const cx = W * 0.5;
    const deskY = floorY + 72;

    if (state.zone === 0) {
      // 🐟 工位：暖色台灯 + 木桌 + 发光键盘 + 滑出抽屉咸鱼 + 金鱼干堆 + 哈基米
      const lampGlow = ctx.createRadialGradient(cx - 88, deskY - 46, 6, cx - 88, deskY - 20, 95);
      lampGlow.addColorStop(0, 'rgba(255, 196, 92, 0.36)');
      lampGlow.addColorStop(1, 'rgba(255, 196, 92, 0)');
      ctx.fillStyle = lampGlow;
      ctx.fillRect(cx - 170, deskY - 120, 190, 160);

      // 办公桌
      fillRoundRect(ctx, cx - 122, deskY - 8, 244, 62, 12, '#b98350', '#7c4a21', 2);
      fillRoundRect(ctx, cx - 114, deskY, 228, 12, 5, '#d19b66');
      // 发光机械键盘
      fillRoundRect(ctx, cx - 56, deskY + 14, 96, 22, 5, '#1e293b', '#38bdf8', 1.5);
      // 暖色台灯
      ctx.strokeStyle = '#64748b'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(cx - 102, deskY + 12); ctx.lineTo(cx - 108, deskY - 38); ctx.lineTo(cx - 84, deskY - 48); ctx.stroke();
      ctx.fillStyle = '#15803d';
      ctx.beginPath(); ctx.moveTo(cx - 98, deskY - 44); ctx.lineTo(cx - 72, deskY - 44); ctx.lineTo(cx - 85, deskY - 62); ctx.closePath(); ctx.fill();

      // 右侧滑出摸鱼抽屉 + 4阶进化咸鱼
      const drawerPull = state.isSlacking || state.evoFlash > 0 ? 28 : 4;
      fillRoundRect(ctx, cx + 52, deskY + 26 + drawerPull * 0.4, 64, 34, 8, '#8b5a2b', '#451a03', 1.8);
      if (drawerPull > 8) {
        const evo = FISH_EVOS[state.fishEvoLv - 1];
        const fx = cx + 84, fy = deskY + 42 + drawerPull * 0.4;
        const wiggle = Math.sin(t * 24) * 3;
        ctx.save();
        ctx.translate(fx, fy + wiggle);
        if (state.evoFlash > 0) {
          ctx.fillStyle = 'rgba(253,224,71,0.35)';
          ctx.beginPath(); ctx.arc(0, 0, 34, 0, Math.PI * 2); ctx.fill();
        }
        ctx.fillStyle = evo.color;
        ctx.beginPath(); ctx.ellipse(0, 0, 18 + state.fishEvoLv * 2, 10 + state.fishEvoLv, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.moveTo(-18, 0); ctx.lineTo(-28, -9); ctx.lineTo(-28, 9); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(9, -2, 3.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(10, -2, 1.8, 0, Math.PI * 2); ctx.fill();
        if (state.fishEvoLv >= 4) {
          ctx.fillStyle = '#fde047';
          ctx.fillText('👑', 0, -14);
        }
        ctx.restore();
      }

      // 桌角金色小鱼干山
      const pileN = Math.min(18, state.fishCount);
      for (let i = 0; i < pileN; i++) {
        const row = Math.floor(i / 5);
        const px = cx + 58 + (i % 5) * 11;
        const py = deskY + 8 - row * 7;
        ctx.fillStyle = '#ffd166';
        ctx.beginPath(); ctx.ellipse(px, py, 7, 3.5, 0.2, 0, Math.PI * 2); ctx.fill();
      }

      // 哈基米方块橘猫
      const catAngry = state.bossZone === 0 && (state.bossState === 'WARN' || state.bossState === 'STARE');
      const catX = cx - 92, catY = deskY + 4 - (catAngry ? Math.abs(Math.sin(t * 16)) * 6 : 0);
      fillRoundRect(ctx, catX - 15, catY - 22, 30, 22, 6, '#f59e42', '#9a3412', 1.5);
      ctx.fillStyle = '#111';
      ctx.beginPath(); ctx.arc(catX - 5, catY - 13, 2, 0, Math.PI * 2); ctx.arc(catX + 5, catY - 13, 2, 0, Math.PI * 2); ctx.fill();
      if (catAngry) {
        ctx.fillStyle = '#ff2e4c';
        ctx.font = 'bold 18px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('!', catX, catY - 28);
      }
    } else if (state.zone === 1) {
      // 🤝 同事好感区：咖啡圆桌 + 友善同事 + 咳嗽掩护护盾
      fillRoundRect(ctx, cx - 108, deskY - 6, 216, 56, 22, '#4c1d45', '#f472b6', 2);
      // 同事小陈
      const fx = cx + 62, fy = deskY - 16 + Math.sin(t * 5) * 3;
      fillRoundRect(ctx, fx - 20, fy - 42, 40, 44, 12, '#ec4899');
      fillRoundRect(ctx, fx - 22, fy - 76, 44, 34, 8, '#fce7f3', '#db2777', 2);
      ctx.fillStyle = '#be185d';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(state.isSlacking ? '☕ 谢啦' : '😊 搭子', fx, fy - 54);
      if (state.coughCharges > 0) {
        fillRoundRect(ctx, fx - 44, fy - 102, 88, 20, 10, 'rgba(236,72,153,0.9)', '#fff', 1);
        ctx.fillStyle = '#fff'; ctx.font = 'bold 10px sans-serif';
        ctx.fillText('🛡️ 咳嗽掩护×' + state.coughCharges, fx, fy - 88);
      }
    } else if (state.zone === 2) {
      // ☕ 茶水间：咖啡机 + 卡皮巴拉温泉水池
      fillRoundRect(ctx, cx - 115, deskY - 12, 88, 60, 10, '#78350f', '#fbbf24', 2);
      fillRoundRect(ctx, cx - 96, deskY - 48, 48, 38, 8, '#334155', '#fbbf24', 1.5);
      ctx.fillStyle = '#fde047'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('☕ 咖啡机', cx - 72, deskY - 26);

      // 卡皮巴拉泡温泉
      fillRoundRect(ctx, cx + 10, deskY - 4, 108, 52, 24, '#e2e8f0', '#38bdf8', 2.5);
      fillRoundRect(ctx, cx + 18, deskY + 4, 92, 36, 18, '#38bdf8');
      const capY = deskY + 14 + Math.sin(t * 3) * 3;
      fillRoundRect(ctx, cx + 44, capY - 14, 42, 26, 10, '#8d5b3e');
      ctx.fillStyle = '#f97316';
      ctx.beginPath(); ctx.arc(cx + 65, capY - 19, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 10px sans-serif';
      ctx.fillText('卡皮巴拉', cx + 65, deskY + 42);
    } else {
      // 🛋️ 休息区：舒适沙发 + 零食机 + 口袋现金提示
      fillRoundRect(ctx, cx - 116, deskY - 18, 152, 68, 16, '#1e3a8a', '#38bdf8', 2);
      fillRoundRect(ctx, cx - 104, deskY + 10, 128, 32, 10, '#0284c7');
      fillRoundRect(ctx, cx + 48, deskY - 46, 68, 92, 10, '#1e293b', '#4dff9e', 2);
      ctx.fillStyle = '#4dff9e'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('补给机', cx + 82, deskY - 26);
      ctx.fillStyle = '#fde68a'; ctx.font = 'bold 12px sans-serif';
      ctx.fillText('💼 口袋 ¥' + Math.floor(state.pocketCash), cx - 40, deskY - 26);
    }

    // 最后 10 秒：长腿工牌疯狂起跑！
    if (state.badgeRunProgress > 0) {
      const bx = 40 + state.badgeRunProgress * (W - 80);
      const by = deskY + 56 - Math.abs(Math.sin(t * 22)) * 8;
      fillRoundRect(ctx, bx - 12, by - 22, 24, 28, 4, '#f8fafc', '#2563eb', 2);
      ctx.strokeStyle = '#111827'; ctx.lineWidth = 2.5;
      const swing = Math.sin(t * 28) * 7;
      ctx.beginPath(); ctx.moveTo(bx - 5, by + 6); ctx.lineTo(bx - 5 - swing, by + 18); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(bx + 5, by + 6); ctx.lineTo(bx + 5 + swing, by + 18); ctx.stroke();
      ctx.fillStyle = '#ffd166'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('工牌跑啦!', bx, by - 26);
    }
  }

  // ==================== 主角：显示器头吗喽（Q弹缩放 + 棘背龙背鳍） ====================
  function drawPlayer(state, W, floorY) {
    const t = state.totalTime;
    const px = W * 0.5 - (state.zone === 1 ? 38 : 0);
    const hopY = Math.sin(state.hopAnim * Math.PI) * 34;
    const py = floorY + 76 - hopY;
    const sq = state.isSlacking ? (1 + Math.sin(t * 14) * 0.05) : (1 + Math.sin(t * 22) * 0.025);

    ctx.save();
    ctx.translate(px, py);
    ctx.scale(1 / Math.sqrt(sq), sq);

    // 棘背龙发光绿色背鳍（班味 >= 52% 动态长出）
    if (state.banwei >= 52) {
      const finScale = Math.min(1, (state.banwei - 52) / 40);
      ctx.fillStyle = '#22c55e';
      for (let i = 0; i < 4; i++) {
        const fy = -56 + i * 14;
        ctx.beginPath();
        ctx.moveTo(-24, fy);
        ctx.lineTo(-24 - 16 * finScale, fy - 6);
        ctx.lineTo(-24, fy + 10);
        ctx.closePath();
        ctx.fill();
      }
    }

    // 棕色躯干 + 歪红领带
    fillRoundRect(ctx, -22, -48, 44, 52, 16, '#7c4a2b', '#451a03', 1.5);
    fillRoundRect(ctx, -13, -36, 26, 30, 10, '#c99768');
    ctx.fillStyle = '#dc2626';
    ctx.beginPath(); ctx.moveTo(-4, -44); ctx.lineTo(4, -44); ctx.lineTo(2, -18); ctx.closePath(); ctx.fill();

    // 灵动双臂
    const armY = state.isSlacking ? Math.sin(t * 20) * 6 : Math.sin(t * 36) * 4;
    ctx.strokeStyle = '#7c4a2b'; ctx.lineWidth = 9; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-20, -34); ctx.lineTo(-36, -12 + armY); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(20, -34); ctx.lineTo(state.isSlacking && state.zone === 0 ? 52 : 36, -12 - armY); ctx.stroke();

    // 猴耳朵 + CRT 立体显示器头
    ctx.fillStyle = '#7c4a2b';
    ctx.beginPath(); ctx.arc(-34, -76, 9, 0, Math.PI * 2); ctx.arc(34, -76, 9, 0, Math.PI * 2); ctx.fill();
    fillRoundRect(ctx, -32, -104, 64, 52, 10, '#e6e0d2', '#475569', 2);

    // 动态屏幕表情
    const bossDanger = state.bossZone === state.zone && (state.bossState === 'WARN' || state.bossState === 'STARE') && state.isSlacking;
    let scrBg = '#ffffff', scrText = 'Excel', scrCol = '#107c41';
    if (state.cryingLeft > 0) { scrBg = '#1e293b'; scrText = 'T_T老实'; scrCol = '#fde047'; }
    else if (bossDanger) { scrBg = Math.floor(t * 10) % 2 === 0 ? '#1d4ed8' : '#b91c1c'; scrText = ':( 危险!'; scrCol = '#fff'; }
    else if (state.isSlacking) { scrBg = '#065f46'; scrText = ZONES[state.zone].icon + ' 摸鱼'; scrCol = '#4dff9e'; }
    fillRoundRect(ctx, -26, -98, 52, 38, 6, scrBg, '#1e293b', 1.5);
    ctx.fillStyle = scrCol;
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(scrText, 0, -75);

    ctx.restore();
  }

  // ==================== 哈基米大军、弹幕、飘字 ====================
  function drawEffects(state, W, H) {
    // 哈基米大军
    state.hajimiArmy.forEach(c => {
      const x = c.x * W, y = c.y * H;
      fillRoundRect(ctx, x - 14, y - 12, 28, 22, 6, '#f59e42', '#9a3412', 1.5);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('🐱哈气!', x, y - 16);
    });
    // 弹幕
    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'left';
    state.danmaku.forEach(d => {
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillText(d.text, d.x * W + 1.5, d.y * H + 1.5);
      ctx.fillStyle = d.color;
      ctx.fillText(d.text, d.x * W, d.y * H);
    });
    // 飘字
    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'center';
    state.floatTips.forEach(tip => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, tip.life / tip.maxLife));
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      ctx.fillText(tip.text, tip.x * W + 1, tip.y * H + 1);
      ctx.fillStyle = tip.color;
      ctx.fillText(tip.text, tip.x * W, tip.y * H);
      ctx.restore();
    });
  }

  // ==================== 游戏内竖屏安全区 HUD ====================
  function drawHUD(state, lv, W, H) {
    const topY = layout.safeTop;
    const rightLimit = layout.capsuleLeft - 8;
    const cardW = Math.max(180, rightLimit - 14);

    // 左上角主信息卡（避让刘海与微信右上角胶囊！）
    fillRoundRect(ctx, 12, topY, cardW, 74, 14, 'rgba(15,23,42,0.76)', 'rgba(255,255,255,0.16)', 1);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#4dff9e'; ctx.font = 'bold 11px sans-serif';
    drawTextEllipsis(ctx, '第' + lv.id + '关 · ' + lv.name, 22, topY + 17, cardW - 20);

    ctx.fillStyle = '#ffd166'; ctx.font = 'bold 21px sans-serif';
    ctx.fillText('¥' + Math.floor(state.salary), 22, topY + 42);
    ctx.fillStyle = '#94a3b8'; ctx.font = '11px sans-serif';
    ctx.fillText('/ 目标 ¥' + lv.target, 96, topY + 41);

    // 剩余机会（被抓 3 次结束）+ 口袋待存
    const hearts = '❤️'.repeat(Math.max(0, CONFIG.maxCaughtStrikes - state.caughtCount)) + '🖤'.repeat(state.caughtCount);
    ctx.fillStyle = '#e2e8f0'; ctx.font = 'bold 11px sans-serif';
    ctx.fillText(hearts + (state.pocketCash >= 1 ? '  💼待存¥' + Math.floor(state.pocketCash) : '  🐟Lv.' + state.fishEvoLv), 22, topY + 63);

    // 胶囊下方：时钟 + 暂停按钮 + 通缉星
    const subTop = Math.max(topY + 44, layout.capsuleBottom + 6);
    const mins = Math.floor((state.elapsed / lv.duration) * 540);
    const clockStr = String(9 + Math.floor(mins / 60)).padStart(2, '0') + ':' + String(mins % 60).padStart(2, '0');
    fillRoundRect(ctx, W - 122, subTop, 74, 30, 10, 'rgba(15,23,42,0.82)', 'rgba(255,255,255,0.18)', 1);
    ctx.fillStyle = state.rewindFlash > 0 ? '#c084fc' : '#ffffff';
    ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(clockStr, W - 85, subTop + 20);

    fillRoundRect(ctx, W - 44, subTop, 32, 30, 10, 'rgba(15,23,42,0.82)', 'rgba(255,255,255,0.18)', 1);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 14px sans-serif';
    ctx.fillText('⏸', W - 28, subTop + 20);
    addHit('pause', W - 44, subTop, 32, 30);

    // 三条核心数值条（老板怀疑值 / 班味浓度 / 工作进度）
    const barY = topY + 82;
    const barW = W - 24;
    fillRoundRect(ctx, 12, barY, barW, 66, 13, 'rgba(15,23,42,0.74)', 'rgba(255,255,255,0.14)', 1);
    const bars = [
      { label: '怀疑', val: state.suspicion, col: '#ff4757', extra: '★'.repeat(state.wantedStars) },
      { label: '班味', val: state.banwei, col: '#4ade80', extra: state.banwei >= 52 ? '棘背龙' : '' },
      { label: '进度', val: state.workProgress, col: '#38bdf8', extra: Math.ceil(Math.max(0, lv.duration - state.elapsed)) + 's' }
    ];
    bars.forEach((b, i) => {
      const y = barY + 14 + i * 19;
      ctx.textAlign = 'left'; ctx.fillStyle = '#e2e8f0'; ctx.font = 'bold 11px sans-serif';
      ctx.fillText(b.label, 22, y + 4);
      const tx = 58, tw = barW - 118;
      fillRoundRect(ctx, tx, y - 5, tw, 9, 5, 'rgba(255,255,255,0.12)');
      fillRoundRect(ctx, tx, y - 5, Math.max(4, tw * (b.val / 100)), 9, 5, b.col);
      ctx.textAlign = 'right'; ctx.fillStyle = '#cbd5e1'; ctx.font = 'bold 10px sans-serif';
      ctx.fillText(Math.round(b.val) + '%' + (b.extra ? ' ' + b.extra : ''), W - 20, y + 4);
    });

    // 今日任务精简条
    const taskY = barY + 72;
    const doneTasks = state.tasks.filter(x => x.done).length;
    const firstUndone = state.tasks.find(x => !x.done);
    fillRoundRect(ctx, 12, taskY, W - 24, 24, 9, 'rgba(15,23,42,0.68)', 'rgba(56,189,248,0.35)', 1);
    ctx.textAlign = 'left'; ctx.fillStyle = '#7dd3fc'; ctx.font = 'bold 11px sans-serif';
    const taskLine = firstUndone
      ? '📋 任务(' + doneTasks + '/3)：' + firstUndone.label + ' (' + Math.floor(firstUndone.cur) + '/' + firstUndone.target + ') +¥' + firstUndone.reward
      : '✅ 今日 3 任务全部完成！';
    drawTextEllipsis(ctx, taskLine, 20, taskY + 16, W - 40);

    // 顶部事件横幅
    if (state.bannerLeft > 0 && state.bannerText) {
      const by = taskY + 30;
      fillRoundRect(ctx, 16, by, W - 32, 28, 14, state.bannerColor, '#fff', 1.2);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center';
      drawTextEllipsis(ctx, state.bannerText, W * 0.5, by + 18, W - 48);
    }

    // ---------- 底部交互区（适配底部安全区） ----------
    const botSafe = layout.safeBottom;
    const actH = 56;
    const actY = H - botSafe - actH - 8;
    const zoneH = 54;
    const zoneY = actY - zoneH - 8;
    const quickY = zoneY - 34;

    // 快捷按钮：工位喂鱼进化 / 休息区立刻存回工位
    if (state.zone === 0 && state.fishEvoLv < 4) {
      const next = FISH_EVOS[state.fishEvoLv];
      const can = state.fishStock >= next.cost;
      fillRoundRect(ctx, W * 0.5 - 105, quickY, 210, 28, 14, can ? '#d97706' : 'rgba(71,85,105,0.85)', '#fde68a', 1.2);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('🐟 喂鱼进化→' + next.name + ' (' + state.fishStock + '/' + next.cost + ')', W * 0.5, quickY + 18);
      addHit('feedEvo', W * 0.5 - 105, quickY, 210, 28);
    } else if (state.zone === 3 && state.pocketCash >= 10) {
      fillRoundRect(ctx, W * 0.5 - 105, quickY, 210, 28, 14, '#059669', '#a7f3d0', 1.4);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('🏃 携款 ¥' + Math.floor(state.pocketCash) + ' 撤回工位存入', W * 0.5, quickY + 18);
      addHit('extract', W * 0.5 - 105, quickY, 210, 28);
    } else if (state.zone === 1) {
      fillRoundRect(ctx, W * 0.5 - 95, quickY, 190, 24, 12, 'rgba(131,24,67,0.82)', '#f9a8d4', 1);
      ctx.fillStyle = '#fbcfe8'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('🤝 同事好感：' + Math.round(state.colleagueFavor) + '/100', W * 0.5, quickY + 16);
    } else if (state.zone === 2) {
      fillRoundRect(ctx, W * 0.5 - 95, quickY, 190, 24, 12, 'rgba(120,53,15,0.82)', '#fde68a', 1);
      ctx.fillStyle = '#fde68a'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('☕ 八卦进度：' + Math.round(state.gossipGauge) + '%（卡 ' + state.gossipIds.length + '/4）', W * 0.5, quickY + 16);
    }

    // 4 个区域切换按钮（工位 / 同事 / 茶水间 / 休息区）
    const gap = 8;
    const zBtnW = (W - 24 - gap * 3) / 4;
    ZONES.forEach((z, i) => {
      const zx = 12 + i * (zBtnW + gap);
      const isActive = state.zone === i;
      const bossAt = state.bossZone === i;
      const intelTarget = state.intelLeft > 0 && state.bossNextZone === i;
      fillRoundRect(
        ctx, zx, zoneY, zBtnW, zoneH, 13,
        isActive ? 'rgba(16,185,129,0.42)' : 'rgba(15,23,42,0.82)',
        isActive ? '#4dff9e' : (intelTarget ? '#38bdf8' : 'rgba(255,255,255,0.18)'),
        isActive ? 2 : 1.2
      );
      ctx.textAlign = 'center';
      ctx.font = '18px sans-serif';
      ctx.fillText(z.icon, zx + zBtnW * 0.5, zoneY + 24);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 12px sans-serif';
      ctx.fillText(z.name, zx + zBtnW * 0.5, zoneY + 43);
      if (bossAt) {
        ctx.fillStyle = '#ff2e4c';
        ctx.beginPath(); ctx.arc(zx + zBtnW - 10, zoneY + 10, 4.5, 0, Math.PI * 2); ctx.fill();
      }
      addHit('zone', zx, zoneY, zBtnW, zoneH, i);
    });

    // 主按住摸鱼大按钮
    const zInfo = ZONES[state.zone];
    const btnFill = state.isSlacking
      ? (state.zone === 1 ? '#db2777' : state.zone === 2 ? '#d97706' : state.zone === 3 ? '#0284c7' : '#059669')
      : '#1e293b';
    fillRoundRect(ctx, 18, actY, W - 36, actH, 28, btnFill, state.isSlacking ? '#86efac' : 'rgba(255,255,255,0.28)', 2);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 17px sans-serif'; ctx.textAlign = 'center';
    const mainLabel = state.isSlacking
      ? (state.reverseLeft > 0 ? zInfo.activeText + '（反转）' : zInfo.activeText)
      : (state.reverseLeft > 0 ? '按住装忙中（反转）' : zInfo.idleText);
    ctx.fillText(zInfo.icon + ' ' + mainLabel, W * 0.5, actY + 25);
    ctx.fillStyle = 'rgba(255,255,255,0.82)'; ctx.font = '11px sans-serif';
    ctx.fillText(zInfo.subTip, W * 0.5, actY + 44);
    addHit('action', 18, actY, W - 36, actH);

    // 危险红色边缘
    if (state.bossZone === state.zone && (state.bossState === 'WARN' || state.bossState === 'STARE')) {
      ctx.strokeStyle = state.bossState === 'STARE' ? 'rgba(255,32,60,0.85)' : 'rgba(255,110,60,0.55)';
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, W - 10, H - 10);
    }
  }

  // ==================== 各类弹窗界面（纯 Canvas 渲染 + 精确点击区） ====================
  function drawButton(id, x, y, w, h, text, bg, border, data) {
    fillRoundRect(ctx, x, y, w, h, 14, bg || '#1e293b', border || 'rgba(255,255,255,0.22)', 1.5);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(text, x + w * 0.5, y + h * 0.5 + 5);
    addHit(id, x, y, w, h, data);
  }

  function drawMenuOverlay(state, storage, W, H) {
    const save = storage.get();
    const topY = layout.safeTop + 18;
    ctx.textAlign = 'center';
    fillRoundRect(ctx, W * 0.5 - 102, topY, 204, 24, 12, 'rgba(16,185,129,0.22)', '#4dff9e', 1);
    ctx.fillStyle = '#4dff9e'; ctx.font = 'bold 11px sans-serif';
    ctx.fillText('微信小游戏版 · 纯Canvas极速开玩', W * 0.5, topY + 16);

    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 31px sans-serif';
    ctx.fillText('打工人摸鱼大作战', W * 0.5, topY + 62);
    ctx.fillStyle = '#cbd5e1'; ctx.font = '12px sans-serif';
    ctx.fillText('按住摸鱼赚钱 · 松手切Excel装忙 · 撑到18:00下班', W * 0.5, topY + 86);

    const dockH = 228;
    const dockY = H - layout.safeBottom - dockH - 14;
    fillRoundRect(ctx, 18, dockY, W - 36, dockH, 22, 'rgba(15,23,42,0.84)', 'rgba(255,255,255,0.18)', 1.5);

    ctx.fillStyle = '#fde68a'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('🪙 摸鱼点：' + save.slackingPoints + '   |   🃏 八卦图鉴：' + save.gossipCodex.length + '/8', W * 0.5, dockY + 26);

    drawButton('startGame', 32, dockY + 38, W - 64, 48, '🐟 开始摸鱼（第' + (state.levelIdx + 1) + '关）', '#10b981', '#86efac');
    const halfW = (W - 74) * 0.5;
    drawButton('openLevels', 32, dockY + 96, halfW, 42, '📅 选择关卡(6)', '#2563eb', '#93c5fd');
    drawButton('openRank', 42 + halfW, dockY + 96, halfW, 42, '🏆 排行榜', '#d97706', '#fde68a');
    drawButton('openShop', 32, dockY + 148, halfW, 42, '🛒 摸鱼升级', '#7c3aed', '#d8b4fe');
    drawButton('openCodex', 42 + halfW, dockY + 148, halfW, 42, '🃏 八卦图鉴', '#334155', '#94a3b8');
  }

  function drawModalFrame(W, H, title, sub) {
    ctx.fillStyle = 'rgba(7,10,18,0.72)';
    ctx.fillRect(0, 0, W, H);
    const mw = W - 28, mh = Math.min(H - layout.safeTop - layout.safeBottom - 36, 560);
    const mx = 14, my = layout.safeTop + (H - layout.safeTop - layout.safeBottom - mh) * 0.5;
    fillRoundRect(ctx, mx, my, mw, mh, 22, 'rgba(15,23,42,0.95)', 'rgba(255,255,255,0.2)', 1.5);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff'; ctx.font = 'bold 20px sans-serif';
    ctx.fillText(title, W * 0.5, my + 34);
    if (sub) {
      ctx.fillStyle = '#94a3b8'; ctx.font = '12px sans-serif';
      drawTextEllipsis(ctx, sub, W * 0.5, my + 56, mw - 28);
    }
    return { mx: mx, my: my, mw: mw, mh: mh };
  }

  function drawLevelsModal(state, storage, W, H) {
    const save = storage.get();
    const m = drawModalFrame(W, H, '📅 选择打工日（6 关递进）', '通关解锁下一关，星级本地存档');
    const colW = (m.mw - 36) * 0.5;
    LEVELS.forEach((lv, i) => {
      const col = i % 2, row = Math.floor(i / 2);
      const x = m.mx + 14 + col * (colW + 8);
      const y = m.my + 74 + row * 102;
      const unlocked = lv.id <= save.unlockedLevel;
      const st = save.stars[lv.id] || 0;
      fillRoundRect(ctx, x, y, colW, 92, 14, unlocked ? 'rgba(30,41,59,0.92)' : 'rgba(30,41,59,0.4)', unlocked ? lv.theme.accent : '#475569', 1.5);
      ctx.textAlign = 'left';
      ctx.fillStyle = unlocked ? '#4dff9e' : '#64748b'; ctx.font = 'bold 11px sans-serif';
      ctx.fillText('第' + lv.id + '关  ' + (unlocked ? '★'.repeat(st) + '☆'.repeat(3 - st) : '🔒未解锁'), x + 10, y + 22);
      ctx.fillStyle = unlocked ? '#fff' : '#64748b'; ctx.font = 'bold 13px sans-serif';
      drawTextEllipsis(ctx, lv.name, x + 10, y + 46, colW - 20);
      ctx.fillStyle = '#94a3b8'; ctx.font = '11px sans-serif';
      ctx.fillText('目标 ¥' + lv.target + ' · ' + lv.duration + 's', x + 10, y + 72);
      if (unlocked) addHit('pickLevel', x, y, colW, 92, i);
    });
    drawButton('closeModal', m.mx + 16, m.my + m.mh - 56, m.mw - 32, 42, '返回主界面', '#334155');
  }

  function drawShopModal(storage, W, H) {
    const save = storage.get();
    const m = drawModalFrame(W, H, '🛒 摸鱼点永久升级', '当前可用摸鱼点：' + save.slackingPoints + '（纯免费局内赚取）');
    UPGRADES.forEach((u, i) => {
      const y = m.my + 76 + i * 86;
      const lv = save.upgrades[u.id] || 0;
      const maxed = lv >= u.maxLv;
      const cost = u.baseCost + lv * u.stepCost;
      fillRoundRect(ctx, m.mx + 14, y, m.mw - 28, 76, 13, 'rgba(30,41,59,0.9)', 'rgba(255,255,255,0.14)', 1);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#fff'; ctx.font = 'bold 14px sans-serif';
      ctx.fillText(u.ico + ' ' + u.name + ' Lv.' + lv + '/' + u.maxLv, m.mx + 26, y + 30);
      ctx.fillStyle = '#94a3b8'; ctx.font = '11px sans-serif';
      drawTextEllipsis(ctx, u.desc, m.mx + 26, y + 54, m.mw - 135);
      const can = !maxed && save.slackingPoints >= cost;
      drawButton('buyUp', m.mx + m.mw - 98, y + 18, 74, 38, maxed ? '满级' : '🪙' + cost, can ? '#d97706' : '#475569', null, u.id);
    });
    drawButton('closeModal', m.mx + 16, m.my + m.mh - 56, m.mw - 32, 42, '返回', '#334155');
  }

  function drawCodexModal(storage, W, H) {
    const unlocked = storage.get().gossipCodex || [];
    const m = drawModalFrame(W, H, '🃏 八卦卡图鉴 (' + unlocked.length + '/8)', '在茶水间攒满八卦槽掉落并自动收藏');
    const colW = (m.mw - 36) * 0.5;
    GOSSIP_CARDS.forEach((c, i) => {
      const col = i % 2, row = Math.floor(i / 2);
      const x = m.mx + 14 + col * (colW + 8);
      const y = m.my + 74 + row * 94;
      const ok = unlocked.indexOf(c.id) !== -1;
      fillRoundRect(ctx, x, y, colW, 84, 12, ok ? 'rgba(30,41,59,0.95)' : 'rgba(30,41,59,0.45)', ok ? '#fbbf24' : '#475569', 1.2);
      ctx.textAlign = 'left';
      ctx.fillStyle = ok ? '#fde68a' : '#64748b'; ctx.font = 'bold 12px sans-serif';
      drawTextEllipsis(ctx, (ok ? c.ico + ' ' + c.name : '🔒 未解锁八卦卡'), x + 10, y + 26, colW - 18);
      ctx.fillStyle = ok ? '#cbd5e1' : '#64748b'; ctx.font = '10px sans-serif';
      drawTextEllipsis(ctx, ok ? c.desc : '去茶水间吃瓜解锁', x + 10, y + 54, colW - 18);
    });
    drawButton('closeModal', m.mx + 16, m.my + m.mh - 56, m.mw - 32, 42, '返回', '#334155');
  }

  function drawRankModal(state, storage, W, H) {
    const rows = storage.getLeaderboard().slice(0, 8);
    const m = drawModalFrame(W, H, '🏆 本地摸鱼排行榜', '当前花名：' + state.playerName + '（点击下方可改名）');
    rows.forEach((r, i) => {
      const y = m.my + 74 + i * 44;
      fillRoundRect(ctx, m.mx + 14, y, m.mw - 28, 38, 10, r.isPlayer ? 'rgba(16,185,129,0.28)' : 'rgba(30,41,59,0.8)', r.isPlayer ? '#4dff9e' : 'rgba(255,255,255,0.1)', 1.2);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffd166'; ctx.font = 'bold 13px sans-serif';
      ctx.fillText(i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : String(i + 1), m.mx + 24, y + 24);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 13px sans-serif';
      drawTextEllipsis(ctx, r.name + ' · ' + r.tag, m.mx + 54, y + 24, m.mw - 140);
      ctx.textAlign = 'right'; ctx.fillStyle = '#ffd166';
      ctx.fillText('¥' + r.score, m.mx + m.mw - 24, y + 24);
    });
    const hw = (m.mw - 40) * 0.5;
    drawButton('editName', m.mx + 14, m.my + m.mh - 56, hw, 42, '✏️ 修改花名', '#2563eb');
    drawButton('closeModal', m.mx + 26 + hw, m.my + m.mh - 56, hw, 42, '返回', '#334155');
  }

  function drawRogueModal(state, W, H) {
    const m = drawModalFrame(W, H, '⚡ 摸鱼构筑三选一 (' + (state.rogueRound + 1) + '/2)', '点击任意一张强化卡，打造本局最强摸鱼流派');
    state.rogueChoices.forEach((c, i) => {
      const y = m.my + 84 + i * 134;
      fillRoundRect(ctx, m.mx + 16, y, m.mw - 32, 120, 16, 'rgba(30,41,59,0.95)', '#c084fc', 2);
      ctx.textAlign = 'left';
      ctx.font = '28px sans-serif'; ctx.fillText(c.ico, m.mx + 32, y + 54);
      ctx.fillStyle = '#e9d5ff'; ctx.font = 'bold 11px sans-serif';
      ctx.fillText('[' + c.tag + ']', m.mx + 74, y + 32);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 16px sans-serif';
      ctx.fillText(c.name, m.mx + 74, y + 56);
      ctx.fillStyle = '#cbd5e1'; ctx.font = '12px sans-serif';
      drawTextEllipsis(ctx, c.desc, m.mx + 74, y + 84, m.mw - 106);
      addHit('pickRogue', m.mx + 16, y, m.mw - 32, 120, i);
    });
  }

  function drawDialogueModal(state, W, H) {
    const dlg = DIALOGUES[state.activeDialogueKey] || DIALOGUES[30];
    const m = drawModalFrame(W, H, '🤝 ' + dlg.speaker, '同事好感关键对话，选一个回复！');
    fillRoundRect(ctx, m.mx + 18, m.my + 84, m.mw - 36, 92, 14, 'rgba(236,72,153,0.16)', '#f472b6', 1.5);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'center';
    drawTextEllipsis(ctx, dlg.text, W * 0.5, m.my + 136, m.mw - 56);
    dlg.choices.forEach((ch, i) => {
      const y = m.my + 206 + i * 102;
      fillRoundRect(ctx, m.mx + 18, y, m.mw - 36, 86, 14, 'rgba(30,41,59,0.94)', '#f9a8d4', 1.8);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#fff'; ctx.font = 'bold 14px sans-serif';
      drawTextEllipsis(ctx, ch.label, m.mx + 32, y + 36, m.mw - 64);
      ctx.fillStyle = '#fbcfe8'; ctx.font = '12px sans-serif';
      drawTextEllipsis(ctx, ch.hint, m.mx + 32, y + 64, m.mw - 64);
      addHit('pickDialogue', m.mx + 18, y, m.mw - 36, 86, i);
    });
  }

  function drawFakeEndingModal(W, H) {
    const m = drawModalFrame(W, H, '📢 紧急通知：你被优化了！', '……骗你的哈哈哈！这是抽象假结局事件');
    ctx.font = '56px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('🤡', W * 0.5, m.my + 180);
    ctx.fillStyle = '#fde68a'; ctx.font = 'bold 15px sans-serif';
    ctx.fillText('点击下方按钮继续上班，白嫖 +¥30 精神补贴！', W * 0.5, m.my + 236);
    drawButton('dismissFake', m.mx + 26, m.my + 286, m.mw - 52, 52, '气笑了，领 +¥30 继续上班', '#10b981', '#86efac');
  }

  function drawPauseModal(W, H) {
    const m = drawModalFrame(W, H, '⏸ 带薪暂离', '老板已定身，喘口气回来继续摸鱼');
    drawButton('resume', m.mx + 26, m.my + 110, m.mw - 52, 48, '▶ 继续摸鱼', '#10b981', '#86efac');
    drawButton('restart', m.mx + 26, m.my + 174, m.mw - 52, 46, '🔄 重开本关', '#2563eb');
    drawButton('toMenu', m.mx + 26, m.my + 236, m.mw - 52, 46, '🏠 返回主菜单', '#334155');
  }

  function drawResultModal(state, W, H) {
    const lv = LEVELS[state.levelIdx];
    const m = drawModalFrame(
      W, H,
      state.won ? '🎉 18:00 追上工牌下班！' : '📱 被抓满3次·优化成二维码',
      state.titleInfo ? state.titleInfo.quote : ''
    );
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd166'; ctx.font = 'bold 26px sans-serif';
    ctx.fillText(state.won ? ('★'.repeat(state.stars) + '☆'.repeat(3 - state.stars)) : '☠ ☠ ☠', W * 0.5, m.my + 92);

    fillRoundRect(ctx, W * 0.5 - 108, m.my + 104, 216, 26, 13, 'rgba(16,185,129,0.2)', '#4dff9e', 1);
    ctx.fillStyle = '#a7f3d0'; ctx.font = 'bold 13px sans-serif';
    ctx.fillText('称号：' + (state.titleInfo ? state.titleInfo.title : '摸鱼达人'), W * 0.5, m.my + 122);

    ctx.fillStyle = '#ffd166'; ctx.font = 'bold 34px sans-serif';
    ctx.fillText('¥' + Math.floor(state.salary), W * 0.5, m.my + 166);
    ctx.fillStyle = '#cbd5e1'; ctx.font = '12px sans-serif';
    ctx.fillText('🪙 摸鱼点 +' + state.pointsEarned + '  ·  🐟 咸鱼 Lv.' + state.fishEvoLv + '  ·  🃏 八卦卡 ' + state.gossipIds.length + '张', W * 0.5, m.my + 190);

    // 结算输入名字保存到本地排行榜
    const boxY = m.my + 206;
    fillRoundRect(ctx, m.mx + 14, boxY, m.mw - 28, 92, 14, 'rgba(255,209,102,0.12)', '#fbbf24', 1.2);
    ctx.fillStyle = '#fde68a'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText('🏆 留名排行榜（点击花名框可弹出键盘输入）：', m.mx + 24, boxY + 22);
    fillRoundRect(ctx, m.mx + 24, boxY + 34, m.mw - 146, 40, 10, 'rgba(0,0,0,0.42)', '#4dff9e', 1.2);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 14px sans-serif';
    ctx.fillText(state.playerName, m.mx + 34, boxY + 59);
    addHit('editName', m.mx + 24, boxY + 34, m.mw - 146, 40);

    drawButton('saveRank', m.mx + m.mw - 114, boxY + 34, 90, 40, state.scoreSaved ? '✅已上榜' : '保存上榜', state.scoreSaved ? '#059669' : '#d97706');

    // 底部操作按钮
    const by = boxY + 106;
    const hw = (m.mw - 38) * 0.5;
    if (state.won && state.levelIdx < LEVELS.length - 1) {
      drawButton('nextLevel', m.mx + 14, by, m.mw - 28, 44, '🚀 挑战下一关（第' + (state.levelIdx + 2) + '关）', '#10b981', '#86efac');
    } else {
      drawButton('restart', m.mx + 14, by, m.mw - 28, 44, '🔄 再来一局', '#10b981', '#86efac');
    }
    drawButton('shareRun', m.mx + 14, by + 54, hw, 42, '📤 分享给好友', '#0284c7', '#7dd3fc');
    drawButton('openShop', m.mx + 24 + hw, by + 54, hw, 42, '🛒 摸鱼升级', '#7c3aed', '#d8b4fe');
    drawButton('openRank', m.mx + 14, by + 106, hw, 40, '🏆 看排行榜', '#334155');
    drawButton('toMenu', m.mx + 24 + hw, by + 106, hw, 40, '🏠 主菜单', '#334155');
  }

  function render(state, storage) {
    hitRects = [];
    const W = layout.width;
    const H = layout.height;
    const lv = LEVELS[state.levelIdx];

    ctx.save();
    if (state.shakeTime > 0) {
      ctx.translate((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8);
    }

    const stageTop = layout.safeTop + 178;
    const stageBot = H - layout.safeBottom - 166;
    const stageH = Math.max(210, stageBot - stageTop);

    const floorY = drawSceneBackdrop(state, lv, W, H, stageTop, stageH);
    drawBoss(state, lv, W, floorY);
    drawZoneProps(state, W, floorY);
    drawPlayer(state, W, floorY);
    drawEffects(state, W, H);

    if (state.phase === 'PLAYING') {
      drawHUD(state, lv, W, H);
    } else if (state.phase === 'MENU') {
      drawMenuOverlay(state, storage, W, H);
    } else if (state.phase === 'LEVELS') {
      drawLevelsModal(state, storage, W, H);
    } else if (state.phase === 'SHOP') {
      drawShopModal(storage, W, H);
    } else if (state.phase === 'CODEX') {
      drawCodexModal(storage, W, H);
    } else if (state.phase === 'RANK') {
      drawRankModal(state, storage, W, H);
    } else if (state.phase === 'ROGUE') {
      drawRogueModal(state, W, H);
    } else if (state.phase === 'DIALOGUE') {
      drawDialogueModal(state, W, H);
    } else if (state.phase === 'FAKE_END') {
      drawFakeEndingModal(W, H);
    } else if (state.phase === 'PAUSED') {
      drawPauseModal(W, H);
    } else if (state.phase === 'RESULT') {
      drawResultModal(state, W, H);
    }

    ctx.restore();
  }

  return { render, hitTest };
}

module.exports = { createRenderer };
