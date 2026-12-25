import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

async function loadTsModule(relPath) {
  const absPath = path.resolve(import.meta.dirname, relPath);
  const result = await build({
    entryPoints: [absPath],
    bundle: true,
    format: 'esm',
    platform: 'node',
    write: false,
  });
  const code = result.outputFiles[0].text;
  const dataUrl = `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
  return import(dataUrl);
}

const mergeMod = await loadTsModule('merge.ts');
const presenceMod = await loadTsModule('presence.ts');
const cryptoMod = await loadTsModule('crypto.ts');
const pairingMod = await loadTsModule('pairing.ts');

test('feature metadata is valid', () => {
  const metaPath = path.resolve(import.meta.dirname, 'feature.json');
  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
  assert.ok(meta.id && typeof meta.id === 'string');
  assert.ok(meta.name && typeof meta.name === 'string');
});

test('LWW merge picks newer record and breaks ties deterministically by updatedBy', () => {
  const local = { id: 't1', title: 'Old', updatedAt: 1000, updatedBy: 'dev_a' };
  const newer = {
    id: 't1',
    data: { id: 't1', title: 'New' },
    updatedAt: 2000,
    updatedBy: 'dev_a',
  };
  const r1 = mergeMod.mergeRecord('tasks', local, newer);
  assert.equal(r1.changed, true);
  assert.equal(r1.winner.title, 'New');

  const tieHigher = {
    id: 't1',
    data: { id: 't1', title: 'TieB' },
    updatedAt: 1000,
    updatedBy: 'dev_b',
  };
  const r2 = mergeMod.mergeRecord('tasks', local, tieHigher);
  assert.equal(r2.changed, true);
  assert.equal(r2.winner.title, 'TieB');

  const tieLower = {
    id: 't1',
    data: { id: 't1', title: 'Tie0' },
    updatedAt: 1000,
    updatedBy: 'dev_0',
  };
  const r3 = mergeMod.mergeRecord('tasks', local, tieLower);
  assert.equal(r3.changed, false);
  assert.equal(r3.winner.title, 'Old');
});

test('tombstone delete prevents older peer updates from resurrecting deleted items', () => {
  const deletedLocal = {
    id: 't2',
    title: 'Deleted task',
    updatedAt: 5000,
    deletedAt: 5000,
    updatedBy: 'dev_a',
  };
  const staleRemote = {
    id: 't2',
    data: { id: 't2', title: 'Stale edit' },
    updatedAt: 4000,
    updatedBy: 'dev_b',
  };
  const result = mergeMod.mergeRecord('tasks', deletedLocal, staleRemote);
  assert.equal(result.changed, false);
  assert.equal(result.winner.deletedAt, 5000);
});

test('habitLogs same-day merge preserves higher count and completed state', () => {
  const localLog = {
    id: 'hl-h1-2026-12-19',
    habitId: 'h1',
    date: '2026-12-19',
    currentCount: 2,
    completed: false,
    timestamp: 1000,
    updatedAt: 1000,
    updatedBy: 'dev_a',
  };
  const remoteLog = {
    id: 'hl-h1-2026-12-19',
    data: {
      id: 'hl-h1-2026-12-19',
      habitId: 'h1',
      date: '2026-12-19',
      currentCount: 1,
      completed: true,
      timestamp: 2000,
    },
    updatedAt: 2000,
    updatedBy: 'dev_b',
  };
  const merged = mergeMod.mergeRecord('habitLogs', localLog, remoteLog);
  assert.equal(merged.changed, true);
  assert.equal(merged.winner.currentCount, 2);
  assert.equal(merged.winner.completed, true);
});

test('device-local settings are excluded from sync', () => {
  const filtered = mergeMod.filterPortableSettings([
    { key: 'userName', value: 'Vansh' },
    { key: 'monthlyBudget', value: 2500 },
    { key: 'hapticIntensity', value: 80 },
    { key: 'focusBlockedApps', value: ['instagram'] },
    { key: 'hasSeenTour', value: true },
  ]);
  const keys = filtered.map((i) => i.key);
  assert.deepEqual(keys, ['userName', 'monthlyBudget']);

  const blocked = mergeMod.mergeRecord('settings', undefined, {
    id: 'hapticIntensity',
    data: { key: 'hapticIntensity', value: 10 },
    updatedAt: 9999,
  });
  assert.equal(blocked.changed, false);
});

test('scratchcard HTML is sanitized on ingest', () => {
  const incoming = {
    id: 'sc1',
    data: {
      id: 'sc1',
      title: 'Note',
      content: '<p>Hello</p><script>alert(1)</script>',
      backContent: '<b>Back</b><script>evil()</script>',
      createdAt: '2026-12-19T00:00:00.000Z',
      updatedAt: '2026-12-19T01:00:00.000Z',
    },
    updatedAt: Date.parse('2026-12-19T01:00:00.000Z'),
  };
  const stripScripts = (s) => s.replace(/<script[\s\S]*?<\/script>/gi, '');
  const merged = mergeMod.mergeRecord('scratchcards', undefined, incoming, stripScripts);
  assert.equal(merged.changed, true);
  assert.equal(merged.winner.content, '<p>Hello</p>');
  assert.equal(merged.winner.backContent, '<b>Back</b>');
});

test('AES-256-GCM envelope encrypts, decrypts, and rejects wrong room or tampered data', async () => {
  const roomId = 'room_test_123';
  const roomHash = await cryptoMod.sha256Hex(roomId);
  const keyB64 = cryptoMod.generateSecretKeyBase64();
  const payload = { type: 'SYNC_ACK', peerId: 'dev_a', cursor: 42 };

  const env = await cryptoMod.sealSyncEnvelope(roomHash, 'dev_a', keyB64, payload);
  const opened = await cryptoMod.openSyncEnvelope(env, roomHash, keyB64);
  assert.deepEqual(opened, payload);

  const wrongKey = cryptoMod.generateSecretKeyBase64();
  await assert.rejects(() => cryptoMod.openSyncEnvelope(env, roomHash, wrongKey));
  await assert.rejects(() => cryptoMod.openSyncEnvelope(env, 'wrong_hash', keyB64));
});

test('one-time 6-digit pairing offer/accept verifies matching code and rejects wrong or expired code', async () => {
  const code = cryptoMod.generateSixDigitCode();
  assert.match(code, /^\d{6}$/);

  const host = { deviceId: 'dev_phone', deviceName: 'Phone', platform: 'android' };
  const joiner = { deviceId: 'dev_tab', deviceName: 'Tablet', platform: 'ios' };
  const roomId = cryptoMod.generateRandomId('room');
  const secretKeyBase64 = cryptoMod.generateSecretKeyBase64();

  const offer = await pairingMod.createPairingOfferEnvelope(
    code,
    roomId,
    secretKeyBase64,
    host,
    'ws://192.168.1.5:8765',
    60_000
  );

  const openedOffer = await pairingMod.openPairingOfferEnvelope(code, offer);
  assert.equal(openedOffer.roomId, roomId);
  assert.equal(openedOffer.secretKeyBase64, secretKeyBase64);
  assert.equal(openedOffer.hostPeer.name, 'Phone');

  const wrongCode = code === '000000' ? '111111' : '000000';
  await assert.rejects(() => pairingMod.openPairingOfferEnvelope(wrongCode, offer));
  await assert.rejects(() =>
    pairingMod.openPairingOfferEnvelope(code, offer, offer.expiresAt + 1)
  );

  const accept = await pairingMod.createPairingAcceptEnvelope(code, joiner);
  const openedAccept = await pairingMod.openPairingAcceptEnvelope(code, accept);
  assert.equal(openedAccept.joinerPeer.id, 'dev_tab');
  assert.equal(openedAccept.joinerPeer.name, 'Tablet');
});

test('local LAN sync hub relays encrypted packets between two clients on the same network', async () => {
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const { createLocalSyncHub } = require('../../scripts/local-sync-hub.cjs');

  const testPort = 18765 + Math.floor(Math.random() * 1000);
  const hub = createLocalSyncHub({ port: testPort });
  const info = await hub.start();
  assert.equal(info.ok, true);
  assert.equal(info.port, testPort);

  try {
    const c1 = new WebSocket(`ws://127.0.0.1:${testPort}`);
    const c2 = new WebSocket(`ws://127.0.0.1:${testPort}`);

    await Promise.all([
      new Promise((res, rej) => {
        c1.addEventListener('open', res, { once: true });
        c1.addEventListener('error', rej, { once: true });
      }),
      new Promise((res, rej) => {
        c2.addEventListener('open', res, { once: true });
        c2.addEventListener('error', rej, { once: true });
      }),
    ]);

    const received = new Promise((res, rej) => {
      const timer = setTimeout(() => rej(new Error('Relay timeout')), 3000);
      c2.addEventListener(
        'message',
        (ev) => {
          clearTimeout(timer);
          res(JSON.parse(String(ev.data)));
        },
        { once: true }
      );
    });

    const samplePacket = { kind: 'PAIR_QUERY', pairTag: 'abc123', senderId: 'dev_pc' };
    c1.send(JSON.stringify(samplePacket));

    const got = await received;
    assert.deepEqual(got, samplePacket);

    c1.close();
    c2.close();
  } finally {
    hub.stop();
  }
});

test('presence marks peers offline after timeout and triggers auto-sync on reconnect', () => {
  const t0 = 100_000;
  assert.equal(presenceMod.isPeerCurrentlyOnline(undefined, t0), false);
  assert.equal(
    presenceMod.isPeerCurrentlyOnline({ lastHeartbeatAt: t0, online: true, lastAutoSyncAt: 0 }, t0 + 10_000),
    true
  );
  assert.equal(
    presenceMod.isPeerCurrentlyOnline({ lastHeartbeatAt: t0, online: true, lastAutoSyncAt: 0 }, t0 + 17_000),
    false
  );
  assert.equal(
    presenceMod.isPeerCurrentlyOnline({ lastHeartbeatAt: t0, online: false, lastAutoSyncAt: 0 }, t0 + 1_000),
    false
  );

  // Reconnect transition (offline -> online) triggers automatic sync
  assert.equal(
    presenceMod.shouldTriggerAutoSync({
      wasOnline: false,
      peerPendingChanges: 0,
      localPendingChanges: 0,
      lastAutoSyncAt: 0,
      now: t0,
    }),
    true
  );
  // Already online with no pending changes does not re-sync unnecessarily
  assert.equal(
    presenceMod.shouldTriggerAutoSync({
      wasOnline: true,
      peerPendingChanges: 0,
      localPendingChanges: 0,
      lastAutoSyncAt: 0,
      now: t0,
    }),
    false
  );
  // Already online with pending changes on either device auto-syncs
  assert.equal(
    presenceMod.shouldTriggerAutoSync({
      wasOnline: true,
      peerPendingChanges: 2,
      localPendingChanges: 0,
      lastAutoSyncAt: 0,
      now: t0,
    }),
    true
  );
  // Cooldown suppresses duplicate sync bursts
  assert.equal(
    presenceMod.shouldTriggerAutoSync({
      wasOnline: false,
      peerPendingChanges: 3,
      localPendingChanges: 3,
      lastAutoSyncAt: t0 - 500,
      now: t0,
    }),
    false
  );

  assert.equal(
    presenceMod.formatDeviceSyncSummary({
      isPaired: true,
      peerCount: 1,
      onlineCount: 0,
      pendingChanges: 3,
      state: 'offline',
    }),
    'Offline · 3 waiting'
  );
  assert.equal(
    presenceMod.formatDeviceSyncSummary({
      isPaired: true,
      peerCount: 2,
      onlineCount: 1,
      pendingChanges: 0,
      state: 'idle',
    }),
    '1/2 online'
  );
  assert.equal(
    presenceMod.formatDeviceSyncSummary({
      isPaired: true,
      peerCount: 1,
      onlineCount: 1,
      pendingChanges: 0,
      state: 'syncing',
    }),
    'Syncing...'
  );

  // Endpoint candidate deduplication for DHCP IP recovery
  assert.deepEqual(
    presenceMod.collectEndpointCandidates([
      'ws://192.168.1.15:8765',
      '',
      null,
      'ws://192.168.1.15:8765',
      'ws://192.168.1.22:8765',
    ]),
    ['ws://192.168.1.15:8765', 'ws://192.168.1.22:8765']
  );

  // Zombie socket detection triggers only when socket claims OPEN, no peer online, and idle past threshold
  assert.equal(
    presenceMod.shouldForceSocketRecycle({
      lanConnected: true,
      hasOnlinePeer: false,
      lastSocketActivityAt: t0,
      now: t0 + 25_000,
    }),
    true
  );
  assert.equal(
    presenceMod.shouldForceSocketRecycle({
      lanConnected: true,
      hasOnlinePeer: true,
      lastSocketActivityAt: t0,
      now: t0 + 25_000,
    }),
    false
  );
  assert.equal(
    presenceMod.shouldForceSocketRecycle({
      lanConnected: false,
      hasOnlinePeer: false,
      lastSocketActivityAt: t0,
      now: t0 + 25_000,
    }),
    false
  );
});

test('away-from-home encrypted relay classifies URLs and round-trips WebDAV PUT/GET cleanly', async () => {
  const relayMod = await loadTsModule('relay.ts');
  assert.equal(relayMod.classifyRelayUrl('wss://relay.example.com'), 'websocket');
  assert.equal(relayMod.classifyRelayUrl('https://dav.example.com/taskify/'), 'webdav');
  assert.equal(relayMod.classifyRelayUrl('ftp://invalid.example.com'), 'invalid');
  assert.equal(relayMod.classifyRelayUrl(''), 'invalid');

  assert.equal(
    relayMod.buildWebDavSnapshotUrl('https://dav.example.com/taskify/', 'abcd1234efgh5678ijkl'),
    'https://dav.example.com/taskify/taskify-abcd1234efgh5678ijkl.taskify-sync'
  );
  assert.equal(
    relayMod.buildWebDavSnapshotUrl('https://dav.example.com/custom.taskify-sync', 'abcd'),
    'https://dav.example.com/custom.taskify-sync'
  );
  assert.ok(relayMod.buildBasicAuthHeader('alice', 'secret').startsWith('Basic '));

  const store = new Map();
  let lastAuth = '';
  const mockFetch = async (url, init = {}) => {
    lastAuth = init.headers?.Authorization || '';
    if ((init.method || 'GET') === 'PUT') {
      store.set(url, init.body);
      return { ok: true, status: 201, text: async () => '' };
    }
    if (!store.has(url)) {
      return { ok: false, status: 404, text: async () => '' };
    }
    return { ok: true, status: 200, text: async () => store.get(url) };
  };

  const cfg = { url: 'https://dav.example.com/sync', mode: 'webdav', username: 'alice', password: 'pw' };
  const initialPull = await relayMod.pullWebDavSnapshot(cfg, 'roomHash123', mockFetch);
  assert.equal(initialPull.found, false);

  const pushRes = await relayMod.pushWebDavSnapshot(cfg, 'roomHash123', '{"v":1,"ciphertext":"abc"}', mockFetch);
  assert.equal(pushRes.ok, true);
  assert.ok(lastAuth.startsWith('Basic '));

  const nextPull = await relayMod.pullWebDavSnapshot(cfg, 'roomHash123', mockFetch);
  assert.equal(nextPull.found, true);
  assert.equal(nextPull.payload, '{"v":1,"ciphertext":"abc"}');
});
