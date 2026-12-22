'use strict';

const { UPGRADES, NPC_LEADERBOARD, LEVELS } = require('./config');

const STORAGE_KEY = 'moyu_wx_save_v1';

function createDefaultSave() {
  return {
    unlockedLevel: 1,
    stars: {},
    slackingPoints: 0,
    upgrades: { fishBag: 0, thickSkin: 0, espresso: 0, sofaPad: 0 },
    gossipCodex: [],
    leaderboard: [],
    lastName: '吗喽本喽'
  };
}

function createStorage(wxApi) {
  let data = createDefaultSave();

  function load() {
    try {
      const raw = wxApi.getStorageSync(STORAGE_KEY);
      if (raw && typeof raw === 'object') {
        data = Object.assign(createDefaultSave(), raw);
        data.upgrades = Object.assign(createDefaultSave().upgrades, raw.upgrades || {});
      } else if (typeof raw === 'string' && raw.length > 0) {
        const parsed = JSON.parse(raw);
        data = Object.assign(createDefaultSave(), parsed);
        data.upgrades = Object.assign(createDefaultSave().upgrades, parsed.upgrades || {});
      }
    } catch (e) {
      data = createDefaultSave();
    }
    return data;
  }

  function save() {
    try {
      wxApi.setStorageSync(STORAGE_KEY, data);
    } catch (e) {
      // 忽略极端存储满异常，保证不崩溃
    }
  }

  load();

  return {
    get() { return data; },
    reload: load,
    setName(name) {
      const clean = String(name || '吗喽本喽').trim().slice(0, 10) || '吗喽本喽';
      data.lastName = clean;
      save();
      return clean;
    },
    addPoints(pts) {
      data.slackingPoints += Math.max(0, Math.floor(pts));
      save();
    },
    unlockGossip(cardId) {
      if (data.gossipCodex.indexOf(cardId) === -1) {
        data.gossipCodex.push(cardId);
        save();
      }
    },
    recordLevel(levelId, stars, won) {
      if (won) {
        data.stars[levelId] = Math.max(data.stars[levelId] || 0, stars);
        if (levelId < LEVELS.length) {
          data.unlockedLevel = Math.max(data.unlockedLevel, levelId + 1);
        }
      }
      save();
    },
    buyUpgrade(id) {
      const u = UPGRADES.find(x => x.id === id);
      if (!u) return false;
      const lv = data.upgrades[id] || 0;
      if (lv >= u.maxLv) return false;
      const cost = u.baseCost + lv * u.stepCost;
      if (data.slackingPoints < cost) return false;
      data.slackingPoints -= cost;
      data.upgrades[id] = lv + 1;
      save();
      return true;
    },
    saveScore(name, salary, title) {
      const clean = String(name || data.lastName || '吗喽本喽').trim().slice(0, 10) || '吗喽本喽';
      const sc = Math.floor(salary);
      data.lastName = clean;
      const existing = data.leaderboard.find(x => x.name === clean);
      if (existing) {
        if (sc >= existing.score) {
          existing.score = sc;
          existing.tag = title;
        }
      } else {
        data.leaderboard.push({ name: clean, tag: title, score: sc });
      }
      data.leaderboard.sort((a, b) => b.score - a.score);
      data.leaderboard = data.leaderboard.slice(0, 8);
      save();
      return clean;
    },
    getLeaderboard() {
      const rows = NPC_LEADERBOARD.map(x => ({ name: x.name, tag: x.tag, score: x.score, isPlayer: false }));
      (data.leaderboard || []).forEach(p => {
        rows.push({ name: p.name, tag: p.tag || '摸鱼达人', score: p.score, isPlayer: true });
      });
      rows.sort((a, b) => b.score - a.score);
      return rows;
    }
  };
}

module.exports = { createStorage, STORAGE_KEY };
