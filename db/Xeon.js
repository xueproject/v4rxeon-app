// db/xeon.js
const fs = require('fs');
const path = require('path');

const GITHUB_RAW = process.env.XEON_DB_URL ||
  'https://raw.githubusercontent.com/xueproject/v4rxeonV1/main/db/Xeon.js';

const FIRST_LOGIN_PATH = path.join(__dirname, 'firstLogin.json');

let cache = { data: null, ts: 0 };
const CACHE_TTL = 60 * 1000;

async function loadAccounts() {
  if (cache.data && Date.now() - cache.ts < CACHE_TTL) return cache.data;

  const res = await fetch(GITHUB_RAW + '?t=' + Date.now());
  if (!res.ok) throw new Error('Gagal fetch DB: ' + res.status);
  const text = await res.text();

  const module = { exports: [] };
  const fn = new Function('module', 'exports', text + '\nreturn module.exports;');
  const data = fn(module, module.exports);

  if (!Array.isArray(data)) throw new Error('Format db/Xeon.js harus array');
  cache = { data, ts: Date.now() };
  return data;
}

function readFirstLogin() {
  try { return JSON.parse(fs.readFileSync(FIRST_LOGIN_PATH, 'utf8')); }
  catch { return {}; }
}
function writeFirstLogin(obj) {
  fs.writeFileSync(FIRST_LOGIN_PATH, JSON.stringify(obj, null, 2));
}

module.exports = {
  loadAccounts,

  async findByUsername(username) {
    const list = await loadAccounts();
    return list.find(u => u.username === username) || null;
  },

  markFirstLogin(username) {
    const fl = readFirstLogin();
    if (!fl[username]) { fl[username] = Date.now(); writeFirstLogin(fl); }
  },

  isActive(user) {
    if (user.uptime === 'permanent') return true;
    const days = Number(user.uptime);
    if (!days || days <= 0) return false;
    const fl = readFirstLogin();
    const first = fl[user.username];
    if (!first) return true;
    return Date.now() < first + days * 86400 * 1000;
  },

  remainingSeconds(user) {
    if (user.uptime === 'permanent') return -1;
    const days = Number(user.uptime);
    const fl = readFirstLogin();
    const first = fl[user.username];
    if (!first) return days * 86400;
    return Math.max(0, Math.floor((first + days * 86400 * 1000 - Date.now()) / 1000));
  }
};
