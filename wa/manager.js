// wa/manager.js
const makeWASocket = require('@whiskeysockets/baileys').default;
const { useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');
const { Boom } = require('@hapi/boom');
const path = require('path');
const fs = require('fs');

const state = {}; // state[username][senderId] = { sock, status, number, name, pairingCode }

function ensureDir(p) { if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true }); }

async function createSocket(username, senderId) {
  const sessionDir = path.join(__dirname, '..', 'sessions', username, senderId);
  ensureDir(sessionDir);

  const { state: authState, saveCreds } = await useMultiFileAuthState(sessionDir);
  const { version } = await fetchLatestBaileysVersion();

  const sock = makeWASocket({
    version,
    auth: authState,
    printQRInTerminal: false,
    browser: ['V4RXEON', 'Chrome', '1.0'],
    markOnlineOnConnect: false
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
    const s = state[username]?.[senderId];
    if (!s) return;
    if (connection === 'open') {
      s.status = 'connected';
      s.name = sock.user?.name || 'XEON-' + senderId.slice(0, 4);
    } else if (connection === 'close') {
      const code = new Boom(lastDisconnect?.error)?.output?.statusCode;
      if (code === DisconnectReason.loggedOut) {
        s.status = 'disconnected';
      } else {
        s.status = 'pending';
        setTimeout(() => createSocket(username, senderId), 3000);
      }
    }
  });

  return { sock, authState };
}

async function startPairing(username, number, method) {
  const senderId = 's_' + Date.now();
  if (!state[username]) state[username] = {};
  state[username][senderId] = { status: 'pending', number, name: null, sock: null, pairingCode: null };

  const { sock, authState } = await createSocket(username, senderId);
  state[username][senderId].sock = sock;

  if (method === 'pair') {
    if (!authState.creds.registered) {
      const code = await sock.requestPairingCode(number);
      state[username][senderId].pairingCode = code;
      return { senderId, pairingCode: code, status: 'pending' };
    }
  }
  return { senderId, status: 'pending' };
}

function list(username) {
  const s = state[username] || {};
  return Object.entries(s).map(([id, v]) => ({
    id, number: v.number, name: v.name, status: v.status, pairingCode: v.pairingCode
  }));
}

function get(username, senderId) {
  return state[username]?.[senderId] || null;
}

async function send(senderId, jid, text) {
  for (const username of Object.keys(state)) {
    const s = state[username]?.[senderId];
    if (s && s.sock && s.status === 'connected') {
      await s.sock.sendMessage(jid, { text });
      return true;
    }
  }
  throw new Error('Sender tidak ditemukan/tidak terhubung');
}

module.exports = { startPairing, list, get, send };
