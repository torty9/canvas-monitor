// Native-messaging helper. Chrome runs this when the extension's toolbar button
// is clicked and the dashboard is not up yet. It starts the server and exits;
// the server then switches itself off when the last dashboard tab closes.
const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 4747;

function reply(message) {
  const body = Buffer.from(JSON.stringify(message));
  const header = Buffer.alloc(4);
  header.writeUInt32LE(body.length, 0);
  process.stdout.write(Buffer.concat([header, body]), () => process.exit(0));
}

function isUp() {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port: PORT, path: '/api/ping', headers: { Host: `localhost:${PORT}` }, timeout: 800 }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function start() {
  if (await isUp()) return reply({ ok: true, already: true });
  fs.mkdirSync(path.join(ROOT, 'data'), { recursive: true });
  const log = fs.openSync(path.join(ROOT, 'data', 'server.log'), 'a');
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js'), '--auto-exit'], {
    cwd: ROOT,
    detached: true, // must outlive this helper
    stdio: ['ignore', log, log],
  });
  child.on('error', (err) => reply({ ok: false, error: err.message }));
  child.unref();
  reply({ ok: true, started: true });
}

// Chrome sends one message: a 4-byte length, then JSON. Any message means "start".
let buffered = Buffer.alloc(0);
let started = false;
process.stdin.on('data', (chunk) => {
  buffered = Buffer.concat([buffered, chunk]);
  if (started || buffered.length < 4 || buffered.length < 4 + buffered.readUInt32LE(0)) return;
  started = true;
  start();
});
process.stdin.on('end', () => {
  if (!started) process.exit(0);
});
