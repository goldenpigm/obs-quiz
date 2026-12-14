import assert from 'node:assert/strict';
import WebSocket from 'ws';

const HOST = process.env.HOST || '127.0.0.1:8787';
const PIN = process.env.PIN || '0000';
const http = (p, o = {}) => fetch(`http://${HOST}${p}`, { ...o, headers: { Origin: `http://${HOST}`, 'Content-Type': 'application/json', ...(o.headers || {}) } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Client {
  constructor(code, role, { dev = '', cookie = '', key = '' } = {}) {
    this.msgs = []; this.state = null; this.role = role;
    this.ws = new WebSocket(`ws://${HOST}/ws/${code}?role=${role}&dev=${dev}${key ? '&k=' + key : ''}`, { headers: { Origin: `http://${HOST}`, ...(cookie ? { Cookie: cookie } : {}) } });
    this.ws.on('message', (d) => { if (String(d) === 'pong') return; const m = JSON.parse(String(d)); if (m.t === 'state') this.state = m; this.msgs.push(m); });
    this.ping = setInterval(() => { if (this.ws.readyState === 1) this.ws.send('ping'); }, 1500);
    this.ws.on('close', () => clearInterval(this.ping));
    this.opened = new Promise((res, rej) => { this.ws.on('open', res); this.ws.on('error', rej); this.ws.on('unexpected-response', (_, r) => rej(new Error('HTTP ' + r.statusCode))); });
  }
  send(o) { this.ws.send(JSON.stringify(o)); }
  async waitState(fn, ms = 4000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (this.state && fn(this.state)) return this.state; await sleep(20); } throw new Error('timeout waiting state; last=' + JSON.stringify(this.state)); }
  async waitMsg(fn, ms = 4000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { const m = this.msgs.find(fn); if (m) return m; await sleep(20); } throw new Error('timeout waiting msg'); }
  close() { this.ws.close(); }
}

let r = await http('/api/login', { method: 'POST', body: JSON.stringify({ pin: 'wrong' }) });
assert.equal(r.status, 401, 'PIN ผิดต้องถูกปฏิเสธ');
assert.equal((await http('/api/session')).status, 200);
assert.equal((await (await http('/api/session')).json()).ok, false);
r = await http('/api/login', { method: 'POST', body: JSON.stringify({ pin: PIN }) });
assert.equal(r.status, 200);
const cookie = r.headers.get('set-cookie').split(';')[0];
assert.ok(cookie.startsWith('oq_admin='));
assert.equal((await (await http('/api/session', { headers: { Cookie: cookie } })).json()).ok, true);
assert.equal((await http('/api/session', { headers: { Cookie: 'oq_admin=1.abc' } }).then((x) => x.json())).ok, false, 'คุกกี้ปลอมต้องไม่ผ่าน');
console.log('✔ ล็อกอิน');

r = await http('/api/rooms', { method: 'POST', body: JSON.stringify({ drive: 'https://drive.google.com/drive/folders/abcdefghijk1234' }) });
assert.equal(r.status, 401);
console.log('✔ สร้างห้องต้องล็อกอิน');

r = await http('/api/rooms', { method: 'POST', headers: { Cookie: cookie }, body: JSON.stringify({ drive: 'https://drive.google.com/drive/folders/abcdefghijk1234', kind: 'team', custom: true, max: 0, late: true, lockMs: 3000 }) });
const room = await r.json();
assert.equal(r.status, 200, JSON.stringify(room));
assert.match(room.code, /^[A-Z2-9]{4}$/);
const CODE = room.code;
console.log('✔ สร้างห้อง', CODE, room.images, 'รูป');

await assert.rejects(new Client(CODE, 'admin').opened, /403/, 'Admin WS ไม่มีคุกกี้ต้องถูกปฏิเสธ');
await assert.rejects(new Client('ZZZZ', 'player', { dev: 'x' }).opened, /404/, 'ห้องที่ไม่มีอยู่');
console.log('✔ Admin WS ต้องมีคุกกี้ · ห้องที่ไม่มี = 404');

let admin = new Client(CODE, 'admin', { cookie });
await admin.opened;
const lobbyState = await admin.waitState((s) => s.screen === 'lobby');
const KEY = lobbyState.pk;
assert.match(KEY, /^[0-9a-f]{32}$/, 'Admin ได้โทเคน Preview');
const wrongKey = (KEY[0] === '0' ? '1' : '0') + KEY.slice(1);
for (const bad of ['', 'abc', wrongKey, KEY + '0']) {
  const denied = new Client(CODE, 'preview', { key: bad });
  await denied.opened;
  await denied.waitMsg((m) => m.t === 'denied');
  assert.equal(denied.state, null, 'Preview ที่โทเคนผิดต้องไม่ได้สถานะ');
}
await sleep(300);
assert.equal(admin.state.previewUp, false, 'Preview ที่ถูกปฏิเสธไม่นับว่าต่ออยู่');
const preview = new Client(CODE, 'preview', { key: KEY });
await preview.opened;
await preview.waitState((s) => s.screen === 'lobby');
await admin.waitState((s) => s.previewUp === true);
assert.equal(preview.state.pk, undefined, 'Preview ไม่เห็นโทเคนในสถานะ');
console.log('✔ Preview ต้องมีโทเคนของห้อง · ไม่มี/ผิด = denied และไม่ได้ข้อมูล');
admin.send({ t: 'cmd', cmd: 'reloadImg' });

const N = 12;
const players = Array.from({ length: N }, (_, i) => new Client(CODE, 'player', { dev: 'dev' + i }));
await Promise.all(players.map((p) => p.opened));
players.forEach((p, i) => p.send({ t: 'join', fresh: true, nick: 'P' + i, req: 'r' + i }));
await Promise.all(players.map((p, i) => p.waitMsg((m) => m.t === 'joined' && m.req === 'r' + i)));
const st = await admin.waitState((s) => s.teams.length === N && s.teams.every((t) => t.online));
assert.equal(st.teams.length, N);
const ps = await players[0].waitState((s) => s.teams?.length === N);
assert.equal(st.drive, 'abcdefghijk1234'.slice(0, 15));
assert.equal(ps.drive, undefined, 'มือถือไม่ได้รับรหัสโฟลเดอร์ Drive');
assert.equal(preview.state.drive, undefined, 'Preview ไม่ได้รับรหัสโฟลเดอร์ Drive');
assert.equal(preview.state.imgs.length, room.images, 'Preview ได้รายการรหัสรูปเพื่อเตรียมรูป');
assert.equal(players[0].state.imgs, undefined, 'มือถือไม่ได้รหัสรูป');
console.log('✔ ผู้เล่น', N, 'เครื่องเข้าห้อง และเห็นกันครบ');

admin.send({ t: 'cmd', cmd: 'start' });
await preview.waitState((s) => s.screen === 'game' && s.phase === 'countdown');
await players[3].waitState((s) => s.phase === 'countdown');
const t0 = Date.now();
await preview.waitState((s) => s.phase === 'open', 5000);
const dt = Date.now() - t0;
assert.ok(dt > 1500 && dt < 4500, 'นับถอยหลังเริ่มเกมราว 3 วินาที (วัดได้ ' + dt + ' ms)');
console.log('✔ เริ่มเกม นับ 3-2-1 แล้วเปิดรูปแรก', dt, 'ms');

const hidden = await preview.waitState((s) => s.phase === 'open');
assert.equal(hidden.modeHidden, true, 'Preview ซ่อนหมวดไว้ก่อน');
assert.equal(hidden.mode, '', 'Preview ไม่ได้รับชื่อหมวดจริง');
assert.equal(players[0].state.mode, undefined, 'มือถือไม่ได้รับหมวด');
const adminMode = (await admin.waitState((s) => s.phase === 'open' && s.canRevealMode === true)).mode;
assert.ok(adminMode.length > 0, 'Admin เห็นหมวดจริง');
admin.send({ t: 'cmd', cmd: 'revealMode' });
const shown = await preview.waitState((s) => s.modeHidden === false);
assert.equal(shown.mode, adminMode, 'Admin กดโชว์ → Preview ได้หมวดจริง');
console.log('✔ หมวดบน Preview เป็น ???? จนกว่า Admin กดโชว์', adminMode);

players.forEach((p, i) => p.send({ t: 'buzz', req: 'b' + i }));
const results = await Promise.all(players.map((p, i) => p.waitMsg((m) => m.t === 'buzzResult' && m.req === 'b' + i)));
const oks = results.filter((m) => m.result === 'ok');
assert.equal(oks.length, 1, 'ต้องมีผู้ชนะ 1 คน แต่ได้ ' + oks.length);
assert.equal(results.filter((m) => m.result === 'late').length, N - 1);
const winner = oks[0].name;
const as = await admin.waitState((s) => s.phase === 'answering');
assert.equal(as.active.name, winner);
assert.ok(as.deadlineIn > 3500 && as.deadlineIn <= 5000);
assert.equal(typeof as.answer, 'string');
assert.ok(as.answer.length > 0, 'Admin เห็นเฉลย');
assert.equal(preview.state.answer, undefined, 'Preview ไม่เห็นเฉลยระหว่างเล่น');
assert.equal(players[0].state.answer, undefined);
console.log('✔ แย่งกดพร้อมกัน', N, 'เครื่อง → ผู้ชนะคนเดียว:', winner);

const winnerIdx = Number(winner.slice(1));
const mate = new Client(CODE, 'player', { dev: 'mate-' + winner });
await mate.opened;
mate.send({ t: 'join', name: winner, req: 'jm' });
await mate.waitMsg((m) => m.t === 'joined' && m.req === 'jm');
mate.send({ t: 'buzz', req: 'bm' });
assert.equal((await mate.waitMsg((m) => m.t === 'buzzResult' && m.req === 'bm')).result, 'teammate', 'เพื่อนในทีมกดซ้ำต้องถูกปฏิเสธ');
await mate.waitState((s) => s.pressedByYou === false);
await players[winnerIdx].waitState((s) => s.pressedByYou === true);
assert.equal(players[(winnerIdx + 1) % N].state.pressedByYou, undefined, 'ทีมอื่นไม่ได้รับสถานะผู้กด');
assert.equal(admin.state.active.name, winner, 'เพื่อนกดซ้ำไม่เปลี่ยนผู้ได้สิทธิ์');
mate.close();
console.log('✔ เพื่อนในทีมเดียวกันกดซ้ำไม่ได้ (teammate) · เครื่องที่กดก่อนยังได้สิทธิ์');

const tA = Date.now();
await admin.waitState((s) => s.phase === 'expired', 8000);
const exp = Date.now() - tA;
assert.ok(exp < 6500, 'หมดเวลาควรเกิดเองราว 5 วินาที (วัดได้ ' + exp + ' ms)');
console.log('✔ หมดเวลาตอบ → expired', exp, 'ms (alarm)');

admin.send({ t: 'cmd', cmd: 'accept' });
const fl = await preview.waitState((s) => s.phase === 'flash');
assert.equal(fl.flash.who, winner);
assert.ok(fl.flash.answer);
assert.equal(fl.teams.find((t) => t.name === winner).score, 1, 'โชว์หมวดแล้วก่อนตอบถูก = 1 คะแนน');
assert.equal(fl.flash.pts, 1);
const pl = players.find((p) => p.state && p.state.teams.some((t) => t.name === winner));
assert.equal((await pl.waitState((s) => s.phase === 'flash')).gain, 1, 'มือถือรู้แต้มที่ได้ตอนป้ายผลตัดสิน');
const tF = Date.now();
await preview.waitState((s) => s.phase === 'open' && s.idx === 1, 6000);
console.log('✔ ตอบถูกหลังโชว์หมวด +1 → ขึ้นรูปถัดไปเอง', Date.now() - tF, 'ms');

players.forEach((p, i) => p.send({ t: 'buzz', req: 'c' + i }));
const res2 = await Promise.all(players.map((p, i) => p.waitMsg((m) => m.t === 'buzzResult' && m.req === 'c' + i)));
assert.equal(res2.filter((m) => m.result === 'ok').length, 1);
const w2 = res2.find((m) => m.result === 'ok').name;
admin.send({ t: 'cmd', cmd: 'decline' });
const lk = await admin.waitState((s) => s.phase === 'open' && s.teams.find((t) => t.name === w2).coolIn > 0);
const lockedIdx = players.findIndex((p, i) => res2[i].name === w2);
players[lockedIdx].send({ t: 'buzz', req: 'd1' });
assert.equal((await players[lockedIdx].waitMsg((m) => m.req === 'd1')).result, 'locked');
console.log('✔ ตอบผิด → ทีมนั้นถูกล็อก กดซ้ำได้ result=locked', lk.teams.find((t) => t.name === w2).coolIn, 'ms เหลือ');
admin.send({ t: 'cmd', cmd: 'undo' });
const undone = await admin.waitState((s) => s.phase === 'expired' && s.undone === true);
assert.equal(undone.modeShown, false, 'ข้อใหม่ยังไม่โชว์หมวด');
assert.equal(undone.points, 2, 'ตอบถูกก่อนโชว์หมวด = 2 คะแนน');
console.log('✔ ย้อนการตัดสิน · ข้อที่ยังไม่โชว์หมวดได้ 2 คะแนน');

const phaseBefore = admin.state.phase, idxBefore = admin.state.idx;
const nReload = () => preview.msgs.filter((m) => m.t === 'cmd' && m.cmd === 'reloadImg').length;
assert.equal(nReload(), 0, 'ตอนอยู่ห้องรอ ไม่ส่งคำสั่งให้ Preview');
admin.send({ t: 'cmd', cmd: 'reloadImg' });
await preview.waitMsg((m) => m.t === 'cmd' && m.cmd === 'reloadImg');
await sleep(300);
assert.equal(nReload(), 1);
assert.ok(players.every((p) => !p.msgs.some((m) => m.cmd === 'reloadImg')), 'ผู้เล่นไม่ควรได้รับคำสั่งโหลดรูป');
assert.equal(admin.state.phase, phaseBefore); assert.equal(admin.state.idx, idxBefore);
console.log('✔ Admin สั่งโหลดรูปใหม่ → จอ Preview ได้รับ (ห้องรอไม่ส่ง · ผู้เล่นไม่ได้รับ · เกมไม่เปลี่ยน)');

admin.close();
await players[0].waitState((s) => s.adminUp === false, 9000);
players[1].send({ t: 'buzz', req: 'p1' });
assert.equal((await players[1].waitMsg((m) => m.req === 'p1')).result, 'paused');
admin = new Client(CODE, 'admin', { cookie });
await admin.opened;
await players[0].waitState((s) => s.adminUp === true, 9000);
console.log('✔ Admin หลุด → ผู้เล่นกดไม่ได้ (paused) · Admin กลับมา → ปกติ');

players[5].close();
const off = await admin.waitState((s) => s.teams.find((t) => t.name === 'P5')?.online === false, 8000);
assert.equal(off.teams.find((t) => t.name === 'P5').online, false);
console.log('✔ เครื่องปิด → ออฟไลน์');

const again = new Client(CODE, 'player', { dev: 'dev5' });
await again.opened;
again.send({ t: 'join', name: 'P5', req: 'z' });
assert.equal((await again.waitMsg((m) => m.t === 'joined')).name, 'P5');
await admin.waitState((s) => s.teams.find((t) => t.name === 'P5')?.online === true, 8000);
console.log('✔ ต่อใหม่ได้ทีมเดิม และกลับมาออนไลน์');

const scoresBefore = JSON.stringify(admin.state.teams.map((t) => [t.name, t.score]));
admin.send({ t: 'cmd', cmd: 'finish' });
const fin = await preview.waitState((s) => s.phase === 'end');
await players[0].waitState((s) => s.phase === 'end');
assert.equal(JSON.stringify(fin.teams.map((t) => [t.name, t.score])), scoresBefore, 'จบเกมทันทีต้องไม่เปลี่ยนคะแนน');
assert.ok(fin.idx < fin.total, 'จบก่อนครบทุกข้อ');
players[1].send({ t: 'buzz', req: 'f1' });
assert.notEqual((await players[1].waitMsg((m) => m.req === 'f1')).result, 'ok', 'หลังจบเกมกดตอบไม่ได้');
console.log('✔ Admin กดจบเกมทันที → Preview และมือถือเข้าสู่ end คะแนนเดิม กดตอบไม่ได้');

admin.send({ t: 'cmd', cmd: 'closeRoom' });
await players[0].waitMsg((m) => m.t === 'cmd' && m.cmd === 'closeRoom');
await sleep(200);
await assert.rejects(new Client(CODE, 'player', { dev: 'q' }).opened, /404/, 'ห้องที่ปิดแล้วเข้าไม่ได้');
console.log('✔ ปิดห้อง → ทุกเครื่องได้รับแจ้ง · ห้องหายไป');

r = await http('/api/rooms', { method: 'POST', headers: { Cookie: cookie }, body: JSON.stringify({ drive: 'abcdefghijk1234', kind: 'team', custom: true }) });
const big = (await r.json()).code;
const crowd = Array.from({ length: 200 }, (_, i) => new Client(big, 'player', { dev: 'c' + i }));
await Promise.all(crowd.map((c) => c.opened));
const extra = new Client(big, 'player', { dev: 'overflow' });
await extra.opened;
await extra.waitMsg((m) => m.t === 'roomfull');
console.log('✔ มือถือเครื่องที่ 201 ถูกปฏิเสธ (roomfull)');
const adm2 = new Client(big, 'admin', { cookie }); await adm2.opened; adm2.send({ t: 'cmd', cmd: 'closeRoom' });
await sleep(300);
crowd.forEach((c) => c.close());

const ip = '203.0.113.' + (1 + Math.floor(Math.random() * 250));
const login = (pin, addr) => http('/api/login', { method: 'POST', headers: { 'CF-Connecting-IP': addr }, body: JSON.stringify({ pin }) });
for (let i = 0; i < 4; i++) assert.equal((await login('bad', ip)).status, 401);
r = await login('bad', ip);
assert.equal(r.status, 429);
assert.ok((await r.json()).retryAfter > 800);
assert.equal((await login(PIN, ip)).status, 429, 'ล็อกอยู่: ใส่ถูกก็เข้าไม่ได้');
assert.equal((await login(PIN, '198.51.100.7')).status, 200, 'IP อื่นไม่ถูกล็อก');
console.log('✔ PIN ผิดครบ 5 ครั้ง → ล็อก IP นั้น 15 นาที, IP อื่นเข้าได้');

const burstIp = '203.0.113.' + (1 + Math.floor(Math.random() * 250));
const burst = await Promise.all(Array.from({ length: 60 }, () => login('bad', burstIp)));
assert.equal(burst.filter((x) => x.status === 401).length, 4, 'ยิงพร้อมกัน 60 ครั้ง ต้องได้ลองจริงไม่เกิน 5 ครั้ง (4 ครั้งตอบ 401, ครั้งที่ 5 ล็อก)');
assert.equal(burst.filter((x) => x.status === 429).length, 56);
assert.equal((await login(PIN, burstIp)).status, 429, 'ยิงพร้อมกันแล้วล็อกต้องไม่หลุด');
for (const nullBody of ['/api/login', '/api/drive-check']) {
  const x = await http(nullBody, { method: 'POST', headers: { 'CF-Connecting-IP': '198.51.100.9' }, body: 'null' });
  assert.ok(x.status < 500, nullBody + ' body null ต้องไม่ตอบ 5xx');
}
console.log('✔ ยิง PIN ผิดพร้อมกัน 60 ครั้ง → ลองได้จริง 5 ครั้ง ล็อกไม่หลุด · body null ไม่ 500');

[admin, preview, ...players, again].forEach((c) => { try { c.close(); } catch {} });
console.log('\nทั้งหมดผ่าน');
process.exit(0);
