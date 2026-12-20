/**
 * Zero-dependency local LAN WebSocket hub (RFC 6455) for Taskify Device Sync.
 *
 * Relays opaque, end-to-end encrypted JSON packets between devices on the
 * same home network (e.g., Ethernet PC <-> Wi-Fi Phone). Never inspects,
 * decrypts, or persists user data.
 */
const http = require('node:http');
const crypto = require('node:crypto');
const os = require('node:os');

const WS_MAGIC_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const DEFAULT_SYNC_PORT = 8765;

function getLanIpv4Addresses() {
  const ifaces = os.networkInterfaces();
  const preferred = [];
  const secondary = [];

  for (const [name, list] of Object.entries(ifaces)) {
    if (!Array.isArray(list)) continue;
    const lowerName = name.toLowerCase();
    const isVirtual =
      lowerName.includes('virtual') ||
      lowerName.includes('vmware') ||
      lowerName.includes('vbox') ||
      lowerName.includes('wsl') ||
      lowerName.includes('hyper-v') ||
      lowerName.includes('docker') ||
      lowerName.includes('tailscale');

    for (const info of list) {
      if (!info || info.family !== 'IPv4' || info.internal) continue;
      if (info.address.startsWith('169.254.')) continue; // link-local fallback
      if (isVirtual) {
        secondary.push(info.address);
      } else {
        preferred.push(info.address);
      }
    }
  }

  return [...preferred, ...secondary];
}

function encodeWsTextFrame(text) {
  const payload = Buffer.from(text, 'utf8');
  const len = payload.length;

  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x81; // FIN + text frame
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }

  return Buffer.concat([header, payload]);
}

function encodeWsControlFrame(opcode, payloadBuf) {
  const body = payloadBuf ? Buffer.from(payloadBuf) : Buffer.alloc(0);
  const header = Buffer.from([0x80 | opcode, Math.min(body.length, 125)]);
  return Buffer.concat([header, body.subarray(0, 125)]);
}

function decodeWsFrames(buffer) {
  const frames = [];
  let offset = 0;

  while (offset + 2 <= buffer.length) {
    const firstByte = buffer[offset];
    const secondByte = buffer[offset + 1];
    const opcode = firstByte & 0x0f;
    const masked = (secondByte & 0x80) !== 0;
    let payloadLen = secondByte & 0x7f;
    let headerLen = 2;

    if (payloadLen === 126) {
      if (offset + 4 > buffer.length) break;
      payloadLen = buffer.readUInt16BE(offset + 2);
      headerLen = 4;
    } else if (payloadLen === 127) {
      if (offset + 10 > buffer.length) break;
      const bigLen = buffer.readBigUInt64BE(offset + 2);
      if (bigLen > BigInt(16 * 1024 * 1024)) {
        return { frames, remaining: Buffer.alloc(0), error: 'Frame too large' };
      }
      payloadLen = Number(bigLen);
      headerLen = 10;
    }

    const maskLen = masked ? 4 : 0;
    const totalLen = headerLen + maskLen + payloadLen;
    if (offset + totalLen > buffer.length) break;

    let payload = buffer.subarray(offset + headerLen + maskLen, offset + totalLen);
    if (masked) {
      const mask = buffer.subarray(offset + headerLen, offset + headerLen + 4);
      const unmasked = Buffer.alloc(payloadLen);
      for (let i = 0; i < payloadLen; i++) {
        unmasked[i] = payload[i] ^ mask[i & 3];
      }
      payload = unmasked;
    }

    frames.push({ opcode, payload });
    offset += totalLen;
  }

  return { frames, remaining: buffer.subarray(offset) };
}

function createLocalSyncHub({ port = DEFAULT_SYNC_PORT } = {}) {
  const clients = new Set();
  const clientAlive = new Map();
  let server = null;
  let keepAliveTimer = null;
  let activePort = port;
  let running = false;

  const getInfo = () => {
    const addresses = getLanIpv4Addresses();
    const primaryIp = addresses[0] || '127.0.0.1';
    return {
      ok: running,
      port: activePort,
      addresses,
      displayAddress: `${primaryIp}:${activePort}`,
      wsUrl: `ws://${primaryIp}:${activePort}`,
    };
  };

  const removeClient = (sock) => {
    clients.delete(sock);
    clientAlive.delete(sock);
  };

  const broadcastText = (sender, text) => {
    const frame = encodeWsTextFrame(text);
    for (const sock of [...clients]) {
      if (sock === sender || sock.destroyed || !sock.writable) {
        if (sock.destroyed || !sock.writable) removeClient(sock);
        continue;
      }
      try {
        sock.write(frame);
      } catch {
        removeClient(sock);
        try {
          sock.destroy();
        } catch {}
      }
    }
  };

  const startKeepAlive = () => {
    if (keepAliveTimer) return;
    keepAliveTimer = setInterval(() => {
      const pingFrame = encodeWsControlFrame(0x09, Buffer.alloc(0));
      for (const sock of [...clients]) {
        if (sock.destroyed || !sock.writable) {
          removeClient(sock);
          continue;
        }
        const alive = clientAlive.get(sock);
        if (alive === false) {
          // Terminates dead half-open mobile/Wi-Fi sockets cleanly
          removeClient(sock);
          try {
            sock.destroy();
          } catch {}
          continue;
        }
        clientAlive.set(sock, false);
        try {
          sock.write(pingFrame);
        } catch {
          removeClient(sock);
          try {
            sock.destroy();
          } catch {}
        }
      }
    }, 20_000);
    if (typeof keepAliveTimer.unref === 'function') {
      keepAliveTimer.unref();
    }
  };

  const start = () =>
    new Promise((resolve) => {
      if (running) {
        resolve(getInfo());
        return;
      }

      server = http.createServer((req, res) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
        if (req.method === 'OPTIONS') {
          res.writeHead(204);
          res.end();
          return;
        }
        if (req.url === '/info' || req.url === '/') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(getInfo()));
          return;
        }
        res.writeHead(404);
        res.end();
      });

      server.on('upgrade', (req, socket) => {
        const key = req.headers['sec-websocket-key'];
        if (!key || typeof key !== 'string') {
          socket.destroy();
          return;
        }

        const accept = crypto
          .createHash('sha1')
          .update(key + WS_MAGIC_GUID)
          .digest('base64');

        socket.write(
          [
            'HTTP/1.1 101 Switching Protocols',
            'Upgrade: websocket',
            'Connection: Upgrade',
            `Sec-WebSocket-Accept: ${accept}`,
            '',
            '',
          ].join('\r\n')
        );

        socket.setNoDelay(true);
        clients.add(socket);
        clientAlive.set(socket, true);

        let rxBuffer = Buffer.alloc(0);

        socket.on('data', (chunk) => {
          clientAlive.set(socket, true);
          rxBuffer = Buffer.concat([rxBuffer, chunk]);
          const { frames, remaining, error } = decodeWsFrames(rxBuffer);
          rxBuffer = remaining;

          if (error) {
            removeClient(socket);
            socket.destroy();
            return;
          }

          for (const frame of frames) {
            if (frame.opcode === 0x08) {
              // Close
              try {
                socket.end(encodeWsControlFrame(0x08, Buffer.alloc(0)));
              } catch {}
              removeClient(socket);
              return;
            }
            if (frame.opcode === 0x0a) {
              // Pong
              clientAlive.set(socket, true);
              continue;
            }
            if (frame.opcode === 0x09) {
              // Ping -> Pong
              try {
                socket.write(encodeWsControlFrame(0x0a, frame.payload));
              } catch {}
              continue;
            }
            if (frame.opcode === 0x01) {
              const text = frame.payload.toString('utf8');
              broadcastText(socket, text);
            }
          }
        });

        const cleanup = () => {
          removeClient(socket);
        };
        socket.on('close', cleanup);
        socket.on('error', cleanup);
        socket.on('end', cleanup);
      });

      server.on('error', (err) => {
        if (err && err.code === 'EADDRINUSE') {
          // Another local Taskify instance already hosts the hub on this port.
          running = true;
          resolve(getInfo());
          return;
        }
        running = false;
        resolve(getInfo());
      });

      server.listen(activePort, '0.0.0.0', () => {
        running = true;
        startKeepAlive();
        resolve(getInfo());
      });
    });

  const stop = () => {
    running = false;
    if (keepAliveTimer) {
      clearInterval(keepAliveTimer);
      keepAliveTimer = null;
    }
    for (const sock of clients) {
      try {
        sock.destroy();
      } catch {}
    }
    clients.clear();
    clientAlive.clear();
    if (server) {
      try {
        server.close();
      } catch {}
      server = null;
    }
  };

  return { start, stop, getInfo };
}

module.exports = {
  DEFAULT_SYNC_PORT,
  getLanIpv4Addresses,
  encodeWsTextFrame,
  decodeWsFrames,
  createLocalSyncHub,
};
