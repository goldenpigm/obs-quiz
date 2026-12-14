import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/game.ts';

const pool = (n = 5): G.PoolItem[] => Array.from({ length: n }, (_, i) => ({ id: `id${i}`, answer: `ans${i}`, mode: i % 2 ? 'B' : 'A' }));
const seqRng = () => 0.999;
const mk = (c: Partial<G.Config> = {}, n = 5) => G.newRoom('ABCD', G.sanitizeConfig({ kind: 'team', ...c } as never), pool(n));
const none = new Set<string>();
const live = (...d: string[]) => new Set(d);
function started(c: Partial<G.Config> = {}, n = 5) {
  const r = mk({ custom: true, ...c }, n);
  for (const nick of ['A', 'B', 'C']) G.join(r, { fresh: true, nick, dev: 'd' + nick }, none);
  assert.ok(G.command(r, { cmd: 'start' }, 1000, seqRng));
  assert.equal(r.phase, 'countdown');
  G.tick(r, 1000 + G.COUNTDOWN_START_MS);
  assert.equal(r.phase, 'open');
  return r;
}
const T = 10_000;

test('ค่าตั้งห้อง: ตั้งชื่อเอง = ปิดเป็นค่าเริ่มต้น, แข่งเดี่ยวบังคับเปิด, ค่าเกินถูกจำกัด', () => {
  const d = G.sanitizeConfig({});
  assert.deepEqual([d.kind, d.custom, d.tn, d.max, d.late, d.sound, d.lockMs], ['team', false, 4, 0, true, true, 15000]);
  const s = G.sanitizeConfig({ kind: 'solo', custom: false, max: 5, tn: 9 });
  assert.deepEqual([s.kind, s.custom, s.tn, s.max], ['solo', true, 0, 0]);
  const c = G.sanitizeConfig({ kind: 'team', custom: false, tn: 999, max: 99, lockMs: 1e12, driveId: 'a b/../c' });
  assert.deepEqual([c.tn, c.max, c.lockMs, c.driveId], [50, 20, 3600000, 'abc']);
  assert.equal(G.sanitizeConfig({ kind: 'team', custom: true, tn: 7 }).tn, 0);
});

test('ห้องที่กำหนดทีมไว้: สร้าง Team 1…N รอ, นับ "เข้าร่วมแล้ว" เมื่อมีเครื่อง, สร้างทีมเพิ่มไม่ได้', () => {
  const r = mk({ custom: false, tn: 3 });
  assert.deepEqual(r.teams.map((t) => t.name), ['Team 1', 'Team 2', 'Team 3']);
  assert.equal(G.joinedTeams(r).length, 0);
  assert.equal(G.join(r, { fresh: true, nick: 'x', dev: 'd1' }, none), null);
  assert.equal(G.join(r, { name: 'Team 9', dev: 'd1' }, none), null);
  assert.deepEqual(G.join(r, { name: 'Team 2', dev: 'd1', req: 'q' }, none), { t: 'joined', req: 'q', name: 'Team 2' });
  assert.deepEqual(G.joinedTeams(r).map((t) => t.name), ['Team 2']);
  assert.equal(G.removeTeam(r, 0), false);
});

test('เข้าร่วม: ระบบตั้งชื่อให้ Team N, ตั้งชื่อเองได้เมื่อเปิด, ชื่อซ้ำต่อท้ายเลข, แข่งเดี่ยวต้องมีชื่อ', () => {
  const r = mk({ custom: true });
  assert.equal((G.join(r, { fresh: true, dev: 'a' }, none) as { name: string }).name, 'Team 1');
  assert.equal((G.join(r, { fresh: true, nick: ' Red<b> ', dev: 'b' }, none) as { name: string }).name, 'Redb');
  assert.equal((G.join(r, { fresh: true, nick: 'redb', dev: 'c' }, none) as { name: string }).name, 'redb 2');
  const off = mk({ custom: false, tn: 2 });
  assert.equal(off.cfg.custom, false);
  const s = mk({ kind: 'solo' });
  assert.equal(G.join(s, { fresh: true, dev: 'a' }, none), null);
  assert.equal((G.join(s, { fresh: true, nick: 'Mint', dev: 'a' }, none) as { name: string }).name, 'Mint');
  const long = G.join(r, { fresh: true, nick: 'x'.repeat(40), dev: 'z' }, none) as { name: string };
  assert.equal(long.name.length, G.NAME_MAX);
});

test('เข้าร่วม: เครื่องย้ายทีมได้, heartbeat ไม่สร้างทีม และไม่ตอบ', () => {
  const r = mk({ custom: true });
  G.join(r, { fresh: true, nick: 'A', dev: 'd1' }, none);
  G.join(r, { fresh: true, nick: 'B', dev: 'd2' }, none);
  G.join(r, { name: 'B', dev: 'd1' }, none);
  assert.deepEqual(r.teams.map((t) => t.devs), [[], ['d2', 'd1']]);
  assert.equal(G.join(r, { name: 'Ghost', dev: 'd9', hb: true }, none), null);
  assert.equal(r.teams.length, 2);
});

test('เครื่องสูงสุดต่อทีม: นับเฉพาะเครื่องที่เชื่อมต่ออยู่ (ทั้งห้องรอและตอนเล่น), เครื่องเดิมกลับเข้าได้', () => {
  const r = mk({ custom: true, max: 2 });
  G.join(r, { fresh: true, nick: 'A', dev: 'd1' }, live('d1'));
  assert.equal((G.join(r, { name: 'A', dev: 'd2' }, live('d1', 'd2')) as { t: string }).t, 'joined');
  const on = live('d1', 'd2');
  assert.deepEqual(G.join(r, { name: 'A', dev: 'd3', req: 'r' }, on), { t: 'full', req: 'r', name: 'A', max: 2 });
  assert.equal(G.join(r, { name: 'A', dev: 'd3', hb: true }, on), null);
  assert.equal((G.join(r, { name: 'A', dev: 'd1' }, on) as { t: string }).t, 'joined');
  assert.equal(r.teams[0].devs.length, 2);
  assert.equal((G.join(r, { name: 'A', dev: 'd3' }, live('d1')) as { t: string }).t, 'joined');
  G.join(r, { fresh: true, nick: 'B', dev: 'd5' }, none);
  assert.ok(G.command(r, { cmd: 'start' }, 0, seqRng)); G.tick(r, 3000);
  const t0 = r.teams[0];
  t0.devs = ['d1', 'd2'];
  assert.equal((G.join(r, { name: 'A', dev: 'd3', req: 'x' }, live('d1', 'd2')) as { t: string }).t, 'full');
  assert.equal((G.join(r, { name: 'A', dev: 'd3', req: 'x' }, live('d1')) as { t: string }).t, 'joined');
});

test('เริ่มเกม: ต้องมีผู้เล่นและมีรูป, ทีมที่กำหนดไว้ที่ไม่มีเครื่องไม่เข้าเกม แต่เป็น slots', () => {
  const r = mk({ custom: true });
  assert.equal(G.command(r, { cmd: 'start' }, 0), false);
  const e = G.newRoom('X', G.sanitizeConfig({ custom: true }), []);
  G.join(e, { fresh: true, nick: 'A', dev: 'd' }, none);
  assert.equal(G.command(e, { cmd: 'start' }, 0), false);
  const f = mk({ custom: false, tn: 3 });
  G.join(f, { name: 'Team 2', dev: 'd1' }, none);
  assert.ok(G.command(f, { cmd: 'start' }, 0, seqRng));
  assert.deepEqual(f.teams.map((t) => t.name), ['Team 2']);
  assert.deepEqual(G.slots(f), ['Team 1', 'Team 3']);
  assert.equal((G.join(f, { name: 'Team 3', dev: 'd2' }, none) as { t: string }).t, 'joined');
  assert.deepEqual(f.teams.map((t) => t.name), ['Team 2', 'Team 3']);
  assert.equal(G.join(f, { name: 'Team 3x', dev: 'd3' }, none), null);
});

test('นับ 3-2-1: countdown → เปิดรูปแรก, ลำดับรูปสลับตาม rng', () => {
  const r = mk({ custom: true }, 4);
  G.join(r, { fresh: true, nick: 'A', dev: 'd' }, none);
  G.startGame(r, 100, () => 0);
  assert.equal(r.phase, 'countdown');
  assert.equal(G.nextWake(r), 100 + G.COUNTDOWN_START_MS);
  assert.equal(G.tick(r, 100 + G.COUNTDOWN_START_MS - 1), false);
  assert.equal(G.tick(r, 100 + G.COUNTDOWN_START_MS), true);
  assert.equal(r.phase, 'open');
  assert.deepEqual([...r.order].sort(), [0, 1, 2, 3]);
  assert.notDeepEqual(r.order, [0, 1, 2, 3]);
});

test('กดตอบ: คนแรกได้สิทธิ์ คนถัดมา "late", เพื่อนร่วมทีมกดซ้ำ ok, ก่อนเปิดรูป late', () => {
  const r = mk({ custom: true });
  for (const n of ['A', 'B']) G.join(r, { fresh: true, nick: n, dev: 'd' + n }, none);
  G.startGame(r, 0, seqRng);
  assert.equal(G.buzz(r, 'A', 10), 'late');
  G.tick(r, 3000);
  assert.equal(G.buzz(r, 'B', T), 'ok');
  assert.equal(G.buzz(r, 'A', T + 1), 'late');
  assert.equal(G.buzz(r, 'B', T + 2), 'ok');
  assert.equal(G.buzz(r, 'ZZ', T), 'unknown');
  assert.deepEqual([r.phase, r.active, r.deadline], ['answering', 1, T + G.ANSWER_MS]);
});

test('หมดเวลาตอบ 5 วินาที → expired (Admin ยังตัดสินได้), nextWake คือเวลาหมด', () => {
  const r = started();
  G.buzz(r, 'A', T);
  assert.equal(G.nextWake(r), T + G.ANSWER_MS);
  assert.equal(G.tick(r, T + G.ANSWER_MS - 1), false);
  assert.equal(G.tick(r, T + G.ANSWER_MS), true);
  assert.equal(r.phase, 'expired');
  assert.equal(G.buzz(r, 'B', T + 6000), 'late');
  assert.ok(G.accept(r, T + 7000));
  assert.equal(r.teams[0].score, G.POINTS_BLIND);
});

test('ตอบผิด: ทีมนั้นถูกล็อกตาม lockMs, ทีมอื่นกดได้, ล็อกหมดแล้วกดได้ใหม่', () => {
  const r = started({ lockMs: 15000 });
  G.buzz(r, 'A', T);
  assert.ok(G.decline(r, T + 1000));
  assert.deepEqual([r.phase, r.active, r.teams[0].coolUntil], ['open', null, T + 1000 + 15000]);
  assert.equal(G.buzz(r, 'A', T + 2000), 'locked');
  assert.equal(G.buzz(r, 'B', T + 2000), 'ok');
  G.decline(r, T + 3000);
  assert.equal(G.buzz(r, 'A', T + 1000 + 15000), 'ok');
  G.command(r, { cmd: 'setCooldown', sec: 30 }, 0);
  assert.equal(r.cfg.lockMs, 30000);
  assert.equal(r.teams[0].lockTotal, 15000);
});

test('เปลี่ยนข้อ: ล้างล็อกของทุกทีม ทั้งตอนข้ามและตอบถูกแล้วขึ้นข้อถัดไป', () => {
  const r = started({ lockMs: 15000 }, 4);
  G.buzz(r, 'A', T); G.decline(r, T + 1);
  G.buzz(r, 'B', T + 2); G.decline(r, T + 3);
  assert.deepEqual([r.teams[0].coolUntil > 0, r.teams[1].coolUntil > 0], [true, true]);
  assert.ok(G.skip(r, T + 4));
  assert.deepEqual(r.teams.map((t) => [t.coolUntil, t.lockTotal]), [[0, 0], [0, 0], [0, 0]]);
  G.tick(r, T + 4 + G.COUNTDOWN_NEXT_MS);
  assert.equal(G.buzz(r, 'A', T + 3005), 'ok');
  G.accept(r, T + 3006);
  G.tick(r, T + 3006 + G.FLASH_MS); G.tick(r, T + 3006 + G.FLASH_MS + G.COUNTDOWN_NEXT_MS);
  G.buzz(r, 'C', T + 9000); G.decline(r, T + 9001);
  assert.equal(r.teams[2].coolUntil > 0, true);
  G.skip(r, T + 9002);
  assert.deepEqual(r.teams.map((t) => t.coolUntil), [0, 0, 0]);
  const v = G.view(r, 'player', { live: new Set(), now: T + 9003, previewUp: false, adminUp: true, audio: false, prep: undefined }) as { teams: { coolIn: number }[] };
  assert.deepEqual(v.teams.map((t) => t.coolIn), [0, 0, 0]);
});

test('เปลี่ยนข้อ: ล้างล็อกตอนขึ้นข้อสุดท้ายจนจบเกมด้วย และย้อนการข้ามคืนล็อกของข้อเดิม', () => {
  const r = started({ lockMs: 15000 }, 2);
  G.buzz(r, 'A', T); G.decline(r, T + 1);
  G.skip(r, T + 2);
  G.tick(r, T + 2 + G.COUNTDOWN_NEXT_MS);
  G.buzz(r, 'B', T + 3003); G.decline(r, T + 3004);
  G.skip(r, T + 3005);
  assert.equal(r.phase, 'end');
  assert.deepEqual(r.teams.map((t) => t.coolUntil), [0, 0, 0]);
  const q = started({ lockMs: 15000 }, 3);
  G.buzz(q, 'A', T); G.decline(q, T + 1);
  G.skip(q, T + 2);
  assert.equal(q.teams[0].coolUntil, 0);
  G.undo(q);
  assert.equal(q.teams[0].coolUntil, T + 1 + 15000);
});

test('ตอบถูก: ได้คะแนน, ป้ายผลตัดสิน 2.4 วินาที แล้วขึ้นรูปถัดไป, ครบทุกรูป = จบเกม', () => {
  const r = started({}, 2);
  G.buzz(r, 'B', T);
  assert.ok(G.accept(r, T + 100));
  assert.deepEqual([r.phase, r.flash], ['flash', { who: 'B', answer: 'ans0', pts: 2 }]);
  assert.equal(G.nextWake(r), T + 100 + G.FLASH_MS);
  G.tick(r, T + 100 + G.FLASH_MS); G.tick(r, T + 100 + G.FLASH_MS + G.COUNTDOWN_NEXT_MS);
  assert.deepEqual([r.phase, r.idx, r.active, r.teams[1].score], ['open', 1, null, 2]);
  G.buzz(r, 'C', T + 5000); G.accept(r, T + 5100);
  G.tick(r, T + 5100 + G.FLASH_MS); G.tick(r, T + 5100 + G.FLASH_MS + G.COUNTDOWN_NEXT_MS);
  assert.equal(r.phase, 'end');
  assert.equal(G.nextWake(r), null);
  assert.equal(G.accept(r, 0), false);
});

test('นับ 3 วินาทีก่อนขึ้นรูปถัดไปทุกข้อ ทั้งตอบถูกและข้าม; ข้อสุดท้ายไม่นับ; กดตอบระหว่างนับไม่ได้', () => {
  const r = started({}, 3);
  G.buzz(r, 'A', T); G.accept(r, T + 1);
  G.tick(r, T + 1 + G.FLASH_MS);
  assert.deepEqual([r.phase, r.idx, r.phaseEnd], ['countdown', 1, T + 1 + G.FLASH_MS + G.COUNTDOWN_NEXT_MS]);
  assert.equal(G.nextWake(r), r.phaseEnd);
  assert.equal(G.buzz(r, 'B', T + 3000), 'late');
  assert.equal(G.skip(r, T + 3000), false);
  assert.equal(G.tick(r, r.phaseEnd - 1), false);
  assert.equal(G.tick(r, r.phaseEnd), true);
  assert.deepEqual([r.phase, r.idx], ['open', 1]);
  const view = (now: number) => G.view(r, 'preview', { live: none, now, previewUp: true, adminUp: true, audio: true, prep: undefined }) as { phase: string; countIn: number; imgId: string };
  assert.ok(G.skip(r, T + 9000));
  assert.deepEqual([r.phase, r.idx, view(T + 9000).countIn], ['countdown', 2, G.COUNTDOWN_NEXT_MS]);
  assert.equal(view(T + 9000).imgId, r.pool[r.order[2]].id);
  G.tick(r, T + 9000 + G.COUNTDOWN_NEXT_MS);
  assert.deepEqual([r.phase, r.idx], ['open', 2]);
  assert.ok(G.skip(r, T + 20000));
  assert.equal(r.phase, 'end');
});

test('ข้าม: ไปรูปถัดไปทั้งที่ยังไม่มีใครกด / มีทีมกำลังตอบ; ไม่มีคะแนน', () => {
  const r = started();
  assert.ok(G.skip(r, T));
  assert.equal(r.idx, 1);
  G.tick(r, T + G.COUNTDOWN_NEXT_MS);
  G.buzz(r, 'A', T + 3010);
  assert.ok(G.skip(r, T + 3020));
  G.tick(r, T + 3020 + G.COUNTDOWN_NEXT_MS);
  assert.deepEqual([r.idx, r.phase, r.active], [2, 'open', null]);
  assert.deepEqual(r.teams.map((t) => t.score), [0, 0, 0]);
});

test('ย้อนการตัดสิน: ถูก/ผิด/ข้าม ย้อนได้ตราบที่ยังไม่มีใครกดข้อใหม่', () => {
  const r = started();
  G.buzz(r, 'A', T); G.accept(r, T + 1);
  assert.ok(G.canUndo(r));
  G.tick(r, T + 1 + G.FLASH_MS); G.tick(r, T + 1 + G.FLASH_MS + G.COUNTDOWN_NEXT_MS);
  assert.equal(r.idx, 1);
  assert.ok(G.undo(r));
  assert.deepEqual([r.idx, r.phase, r.active, r.undone, r.teams[0].score], [0, 'expired', 0, true, 0]);
  assert.equal(G.canUndo(r), false);
  assert.ok(G.decline(r, T + 5000));
  assert.ok(G.canUndo(r) && G.undoText(r) === 'ตอบผิดของ A');
  assert.ok(G.undo(r));
  assert.equal(r.teams[0].coolUntil, 0);
  G.accept(r, T + 6000);
  assert.ok(G.canUndo(r));
  assert.ok(G.undo(r));
  assert.equal(r.teams[0].score, 0);
  const s = started();
  G.skip(s, T);
  assert.equal(G.undoText(s), 'ข้ามรูป');
  assert.ok(G.undo(s));
  assert.deepEqual([s.idx, s.phase, s.active], [0, 'open', null]);
  G.buzz(s, 'B', T + 10);
  assert.equal(G.undo(s), false);
});

test('จบเกมแล้วย้อนได้ (ย้อนการตัดสินข้อสุดท้าย)', () => {
  const r = started({}, 1);
  G.buzz(r, 'A', T); G.accept(r, T + 1); G.tick(r, T + 1 + G.FLASH_MS); G.tick(r, T + 1 + G.FLASH_MS + G.COUNTDOWN_NEXT_MS);
  assert.equal(r.phase, 'end');
  assert.ok(G.undo(r));
  assert.deepEqual([r.phase, r.idx, r.teams[0].score], ['expired', 0, 0]);
});

test('จบเกมทันที: ไปหน้า Leader board ทุกช่วงของเกม คะแนนค้างไว้ ไม่มีย้อน และกดซ้ำ/ผิดหน้าไม่ได้', () => {
  const idle = mk({});
  assert.equal(G.command(idle, { cmd: 'finish' }, T), false);
  const phases: Array<(r: ReturnType<typeof started>) => void> = [
    () => {},
    (r) => { G.tick(r, T + G.COUNTDOWN_START_MS); },
    (r) => { G.tick(r, T + G.COUNTDOWN_START_MS); G.buzz(r, 'A', T + G.COUNTDOWN_START_MS + 1); },
    (r) => { G.tick(r, T + G.COUNTDOWN_START_MS); G.buzz(r, 'A', T + G.COUNTDOWN_START_MS + 1); G.tick(r, T + G.COUNTDOWN_START_MS + 1 + G.ANSWER_MS); },
    (r) => { G.tick(r, T + G.COUNTDOWN_START_MS); G.buzz(r, 'A', T + G.COUNTDOWN_START_MS + 1); G.accept(r, T + G.COUNTDOWN_START_MS + 2); },
  ];
  for (const setup of phases) {
    const r = started();
    setup(r);
    const before = r.teams.map((t) => t.score);
    assert.ok(G.command(r, { cmd: 'finish' }, T + 99999));
    assert.deepEqual([r.screen, r.phase, r.active, r.flash, r.last], ['game', 'end', null, null, null]);
    assert.deepEqual(r.teams.map((t) => t.score), before);
    assert.equal(G.nextWake(r), null);
    assert.equal(G.undo(r), false);
    assert.equal(G.command(r, { cmd: 'finish' }, T + 99999), false);
    assert.equal(G.buzz(r, 'B', T + 100000), 'late');
    assert.equal(G.accept(r, T + 100000), false);
    assert.equal(G.skip(r, T + 100000), false);
    assert.equal(G.tick(r, T + 200000), false);
  }
  const r = started();
  G.command(r, { cmd: 'finish' }, T);
  assert.ok(G.command(r, { cmd: 'restart' }, T + 1, seqRng));
  assert.equal(r.phase, 'countdown');
  G.command(r, { cmd: 'finish' }, T + 2);
  assert.ok(G.command(r, { cmd: 'toLobby' }, T + 3));
  assert.equal(r.screen, 'lobby');
});

test('กลับห้องรอ: คะแนนล้าง ทีมและเครื่องอยู่ต่อ; เล่นใหม่สลับรูปใหม่', () => {
  const r = started();
  G.buzz(r, 'A', T); G.accept(r, T + 1);
  assert.ok(G.command(r, { cmd: 'toLobby' }, T + 2));
  assert.deepEqual([r.screen, r.phase, r.teams.map((t) => t.score), r.teams[0].devs], ['lobby', 'idle', [0, 0, 0], ['dA']]);
  assert.ok(G.command(r, { cmd: 'start' }, T + 3, seqRng));
  assert.equal(r.screen, 'game');
  assert.ok(G.command(r, { cmd: 'restart' }, T + 4, seqRng));
  assert.equal(r.phase, 'countdown');
  const f = mk({ custom: false, tn: 3 });
  G.join(f, { name: 'Team 1', dev: 'x' }, none);
  G.startGame(f, 0, seqRng);
  G.toLobby(f);
  assert.deepEqual(f.teams.map((t) => [t.name, t.devs.length]), [['Team 1', 1], ['Team 2', 0], ['Team 3', 0]]);
});

test('เข้าช้า: Admin ปิดรับ / เกมจบแล้ว = ไม่รับ; รับแล้วเริ่ม 0 คะแนนและไม่กระทบข้อที่เล่นอยู่', () => {
  const r = started();
  G.buzz(r, 'A', T);
  const j = G.join(r, { fresh: true, nick: 'Late', dev: 'dl', req: '1' }, none);
  assert.deepEqual(j, { t: 'joined', req: '1', name: 'Late' });
  assert.deepEqual([r.teams[3].score, r.phase, r.active], [0, 'answering', 0]);
  G.command(r, { cmd: 'setLate', on: false }, 0);
  assert.equal(G.join(r, { fresh: true, nick: 'Late2', dev: 'dm' }, none), null);
  assert.equal(r.teams.length, 4);
  G.command(r, { cmd: 'setLate', on: true }, 0);
  const e = started({}, 1);
  G.buzz(e, 'A', T); G.accept(e, T + 1); G.tick(e, T + 1 + G.FLASH_MS); G.tick(e, T + 1 + G.FLASH_MS + G.COUNTDOWN_NEXT_MS);
  assert.equal(G.join(e, { fresh: true, nick: 'Z', dev: 'z' }, none), null);
});

test('ลบทีมในห้องรอ (ไม่ใช่ทีมที่กำหนดไว้)', () => {
  const r = mk({ custom: true });
  G.join(r, { fresh: true, nick: 'A', dev: '1' }, none); G.join(r, { fresh: true, nick: 'B', dev: '2' }, none);
  assert.ok(G.command(r, { cmd: 'remove', team: 0 }, 0));
  assert.deepEqual(r.teams.map((t) => t.name), ['B']);
  assert.equal(G.command(r, { cmd: 'remove', team: 7 }, 0), false);
});

test('มุมมองของแต่ละบทบาท: มือถือไม่เห็นเฉลย/รหัสรูป, Preview เห็นเฉลยเฉพาะตอนป้ายผลตัดสิน, Admin เห็นทั้งหมด', () => {
  const r = started();
  const x = { live: live('dA', 'dB'), now: T, previewUp: true, adminUp: true, audio: true, prep: undefined };
  const p = G.view(r, 'player', x) as Record<string, unknown>, v = G.view(r, 'preview', x) as Record<string, unknown>, a = G.view(r, 'admin', x) as Record<string, unknown>;
  assert.equal('answer' in p || 'imgId' in p || 'mode' in p || 'nextId' in p, false);
  assert.equal(v.imgId, 'id0'); assert.equal('answer' in v, false); assert.equal(v.flash, null);
  assert.equal(a.answer, 'ans0');
  assert.deepEqual((p.teams as { online: boolean }[]).map((t) => t.online), [true, true, false]);
  G.buzz(r, 'A', T); G.accept(r, T + 1);
  const v2 = G.view(r, 'preview', { ...x, now: T + 2 }) as { flash: { answer: string }; phase: string };
  assert.deepEqual([v2.phase, v2.flash.answer], ['flash', 'ans0']);
  const lobby = mk({ custom: false, tn: 2 });
  G.join(lobby, { name: 'Team 1', dev: 'x' }, none);
  const lv = G.view(lobby, 'player', { ...x, live: live('x') }) as { fixed: boolean; teams: { name: string; devs: number }[]; prep?: unknown };
  assert.deepEqual([lv.fixed, lv.teams.map((t) => t.devs), 'prep' in lv && lv.prep !== undefined], [true, [1, 0], false]);
});

test('หมวด: Preview ไม่ได้รับหมวดจริงจนกว่า Admin กดโชว์, ข้อใหม่ซ่อนอีกครั้ง, ตอบถูกแล้วโชว์เอง', () => {
  const r = started();
  const x = { live: none, now: T, previewUp: true, adminUp: true, audio: true, prep: undefined };
  const pv = () => G.view(r, 'preview', x) as { mode: string; modeHidden: boolean };
  const av = () => G.view(r, 'admin', x) as { mode: string; modeShown: boolean; canRevealMode: boolean };
  assert.deepEqual([pv().mode, pv().modeHidden], ['', true]);
  assert.deepEqual([av().mode, av().modeShown, av().canRevealMode], ['A', false, true]);
  assert.ok(G.command(r, { cmd: 'revealMode' }, T));
  assert.deepEqual([pv().mode, pv().modeHidden], ['A', false]);
  assert.deepEqual([av().modeShown, av().canRevealMode], [true, false]);
  assert.equal(G.command(r, { cmd: 'revealMode' }, T), false);
  G.skip(r, T);
  assert.deepEqual([pv().mode, pv().modeHidden], ['', true]);
  G.tick(r, T + G.COUNTDOWN_NEXT_MS);
  G.buzz(r, 'A', T + 3001); G.accept(r, T + 3002);
  assert.deepEqual([r.phase, pv().mode, pv().modeHidden], ['flash', 'B', false]);
});

test('หมวด: โชว์ได้เฉพาะตอนมีโจทย์และข้อนั้นมีหมวด; เริ่มใหม่/กลับห้องรอซ่อนอีกครั้ง', () => {
  const lobby = mk({ custom: true });
  assert.equal(G.command(lobby, { cmd: 'revealMode' }, T), false);
  const r = mk({ custom: true });
  G.join(r, { fresh: true, nick: 'A', dev: 'dA' }, none);
  G.command(r, { cmd: 'start' }, 1000, seqRng);
  assert.equal(G.command(r, { cmd: 'revealMode' }, 1000), false);
  G.tick(r, 1000 + G.COUNTDOWN_START_MS);
  assert.ok(G.command(r, { cmd: 'revealMode' }, T));
  G.command(r, { cmd: 'restart' }, T, seqRng);
  assert.equal(r.modeShown, false);
  G.tick(r, T + G.COUNTDOWN_START_MS);
  G.command(r, { cmd: 'revealMode' }, T);
  G.command(r, { cmd: 'toLobby' }, T);
  assert.equal(r.modeShown, false);
  const plain = G.newRoom('ABCD', G.sanitizeConfig({ kind: 'team', custom: true }), [{ id: 'p', answer: 'x', mode: '' }]);
  G.join(plain, { fresh: true, nick: 'A', dev: 'dA' }, none);
  G.command(plain, { cmd: 'start' }, 1000, seqRng);
  G.tick(plain, 1000 + G.COUNTDOWN_START_MS);
  assert.equal(G.command(plain, { cmd: 'revealMode' }, T), false);
  const v = G.view(plain, 'preview', { live: none, now: T, previewUp: true, adminUp: true, audio: true, prep: undefined }) as { modeHidden: boolean };
  assert.equal(v.modeHidden, false);
});

test('คะแนน: ตอบถูกก่อนโชว์หมวด = 2, หลังโชว์หมวด = 1 (โชว์ระหว่างมีคนกดตอบอยู่ก็นับว่าโชว์แล้ว)', () => {
  const r = started();
  G.buzz(r, 'A', T); G.accept(r, T + 1);
  assert.deepEqual([r.teams[0].score, r.flash?.pts], [2, 2]);
  G.tick(r, T + 1 + G.FLASH_MS); G.tick(r, T + 1 + G.FLASH_MS + G.COUNTDOWN_NEXT_MS);
  G.command(r, { cmd: 'revealMode' }, T + 5000);
  G.buzz(r, 'B', T + 5001); G.accept(r, T + 5002);
  assert.deepEqual([r.teams[1].score, r.flash?.pts], [1, 1]);
  G.tick(r, T + 5002 + G.FLASH_MS); G.tick(r, T + 5002 + G.FLASH_MS + G.COUNTDOWN_NEXT_MS);
  G.buzz(r, 'C', T + 9000);
  G.command(r, { cmd: 'revealMode' }, T + 9001);
  G.accept(r, T + 9002);
  assert.equal(r.teams[2].score, 1);
});

test('คะแนน: ตอบผิดแล้วทีมอื่นตอบถูกก่อนโชว์หมวดยังได้ 2; ข้อที่ไม่มีหมวดได้ 1 เสมอ', () => {
  const r = started();
  G.buzz(r, 'A', T); G.decline(r, T + 1);
  G.buzz(r, 'B', T + 2); G.accept(r, T + 3);
  assert.deepEqual(r.teams.map((t) => t.score), [0, 2, 0]);
  const plain = G.newRoom('ABCD', G.sanitizeConfig({ kind: 'team', custom: true }), [{ id: 'p', answer: 'x', mode: '' }]);
  G.join(plain, { fresh: true, nick: 'A', dev: 'dA' }, none);
  G.command(plain, { cmd: 'start' }, 1000, seqRng);
  G.tick(plain, 1000 + G.COUNTDOWN_START_MS);
  G.buzz(plain, 'A', T); G.accept(plain, T + 1);
  assert.equal(plain.teams[0].score, 1);
});

test('คะแนน: ย้อนการตัดสินคืนคะแนนและสถานะหมวด แล้วตัดสินใหม่ได้แต้มเท่าเดิม', () => {
  const r = started();
  G.buzz(r, 'A', T); G.accept(r, T + 1);
  assert.equal(r.modeShown, true);
  assert.ok(G.undo(r));
  assert.deepEqual([r.teams[0].score, r.modeShown, r.phase], [0, false, 'expired']);
  G.accept(r, T + 2);
  assert.equal(r.teams[0].score, 2);
  G.tick(r, T + 2 + G.FLASH_MS); G.tick(r, T + 2 + G.FLASH_MS + G.COUNTDOWN_NEXT_MS);
  G.command(r, { cmd: 'revealMode' }, T + 5000);
  G.buzz(r, 'B', T + 5001); G.accept(r, T + 5002);
  assert.ok(G.undo(r));
  assert.deepEqual([r.teams[1].score, r.modeShown], [0, true]);
  G.accept(r, T + 5003);
  assert.equal(r.teams[1].score, 1);
  G.tick(r, T + 5003 + G.FLASH_MS); G.tick(r, T + 5003 + G.FLASH_MS + G.COUNTDOWN_NEXT_MS);
  assert.ok(G.skip(r, T + 9000));
  assert.ok(G.undo(r));
  assert.equal(r.modeShown, false);
});

test('ย้อนตอบผิดหลัง Admin โชว์หมวดแล้ว: หมวดยังโชว์อยู่และได้ 1 คะแนน', () => {
  const r = started();
  G.buzz(r, 'A', T); G.decline(r, T + 1);
  assert.ok(G.command(r, { cmd: 'revealMode' }, T + 2));
  assert.ok(G.undo(r));
  assert.deepEqual([r.modeShown, G.pointsFor(r)], [true, 1]);
  G.accept(r, T + 3);
  assert.equal(r.teams[0].score, 1);
});

test('ย้อนข้าม: ข้อที่ข้ามไปแล้วโชว์หมวดไว้ ย้อนกลับมายังโชว์อยู่; ที่ยังไม่โชว์ก็ยังซ่อน', () => {
  const r = started();
  G.command(r, { cmd: 'revealMode' }, T);
  G.skip(r, T + 1);
  assert.equal(r.modeShown, false);
  G.undo(r);
  assert.equal(r.modeShown, true);
  G.tick(r, T + 1 + G.COUNTDOWN_NEXT_MS);
  G.skip(r, T + 2);
  G.tick(r, T + 2 + G.COUNTDOWN_NEXT_MS);
  G.skip(r, T + 3);
  G.undo(r);
  assert.equal(r.modeShown, false);
});

test('ห้องที่บันทึกไว้ก่อนมี modeShown/pts: โหลดแล้วไม่พัง และเกมที่เล่นอยู่ถือว่าหมวดโชว์แล้ว', () => {
  const r = started();
  G.buzz(r, 'A', T); G.accept(r, T + 1);
  const legacy = JSON.parse(JSON.stringify(r));
  delete legacy.modeShown; delete legacy.flash.pts; delete legacy.last.modeShown;
  const m = G.migrate(legacy);
  assert.deepEqual([m.modeShown, m.flash?.pts, m.last?.modeShown], [true, 1, true]);
  const countdown = JSON.parse(JSON.stringify(mk({ custom: true })));
  delete countdown.modeShown;
  assert.equal(G.migrate(countdown).modeShown, false);
  const x = { live: none, now: T, previewUp: true, adminUp: true, audio: true, prep: undefined };
  assert.equal(Number.isFinite((G.view(m, 'admin', x) as { points: number }).points), true);
});

test('จำกัดเครื่องต่อทีม: เข้าด้วยชื่อตัวพิมพ์ต่างกันก็ถูกจำกัดเหมือนกัน', () => {
  const r = G.newRoom('ABCD', G.sanitizeConfig({ kind: 'team', custom: true, max: 2 }), pool());
  const on = new Set(['d1', 'd2']);
  G.join(r, { fresh: true, nick: 'Squad', dev: 'd1' }, none);
  assert.equal(G.join(r, { name: 'Squad', dev: 'd2' }, new Set(['d1']))?.t, 'joined');
  assert.equal(G.join(r, { name: 'Squad', dev: 'd3' }, on)?.t, 'full');
  assert.equal(G.join(r, { name: 'SQUAD', dev: 'd3' }, on)?.t, 'full');
  assert.equal(r.teams[0].devs.length, 2);
});

test('Drive ID ส่งให้ Admin เท่านั้น ไม่ส่งให้ผู้เล่นและ Preview', () => {
  const r = G.newRoom('ABCD', G.sanitizeConfig({ kind: 'team', custom: true, driveId: 'folder123' }), pool());
  const x = { live: none, now: T, previewUp: true, adminUp: true, audio: true, prep: undefined };
  const drive = (role: G.Role) => (G.view(r, role, x) as { drive?: string }).drive;
  assert.deepEqual([drive('admin'), drive('player'), drive('preview')], ['folder123', undefined, undefined]);
  G.join(r, { fresh: true, nick: 'A', dev: 'dA' }, none);
  G.command(r, { cmd: 'start' }, 1000, seqRng);
  assert.deepEqual([drive('admin'), drive('player'), drive('preview')], ['folder123', undefined, undefined]);
});

test('ทีมเดียวกัน: เครื่องที่กดก่อนได้สิทธิ์ เพื่อนในทีมกดซ้ำถูกปฏิเสธ (teammate) ทีมอื่นได้ late', () => {
  const r = started();
  assert.equal(G.buzz(r, 'A', T, 'd1'), 'ok');
  assert.equal(G.buzz(r, 'A', T + 1, 'd1'), 'ok');
  assert.equal(G.buzz(r, 'A', T + 2, 'd2'), 'teammate');
  assert.equal(G.buzz(r, 'B', T + 3, 'd3'), 'late');
  assert.deepEqual([G.isPresser(r, 'd1'), G.isPresser(r, 'd2'), r.deadline], [true, false, T + G.ANSWER_MS]);
  G.tick(r, T + G.ANSWER_MS);
  assert.equal(G.buzz(r, 'A', T + G.ANSWER_MS + 1, 'd2'), 'late');
});

test('ทีมเดียวกัน: ตอบผิดแล้วล็อกทุกเครื่องในทีม, ทีมอื่นกดได้และผู้กดคนใหม่ถูกจำ', () => {
  const r = started();
  G.buzz(r, 'A', T, 'd1'); G.decline(r, T + 1);
  assert.equal(G.buzz(r, 'A', T + 2, 'd1'), 'locked');
  assert.equal(G.buzz(r, 'A', T + 2, 'd2'), 'locked');
  assert.equal(G.buzz(r, 'B', T + 3, 'd3'), 'ok');
  assert.deepEqual([G.isPresser(r, 'd3'), G.isPresser(r, 'd1')], [true, false]);
});

test('ทีมเดียวกัน: ย้อนการตัดสินแล้วผู้ที่ได้สิทธิ์ยังเป็นเครื่องเดิม และเริ่มข้อใหม่ล้างผู้กด', () => {
  const r = started();
  G.buzz(r, 'A', T, 'd1'); G.accept(r, T + 1);
  G.undo(r);
  assert.deepEqual([r.active, r.activeDev, G.isPresser(r, 'd1'), G.isPresser(r, 'd2')], [0, 'd1', true, false]);
  G.accept(r, T + 2);
  G.tick(r, T + 2 + G.FLASH_MS); G.tick(r, T + 2 + G.FLASH_MS + G.COUNTDOWN_NEXT_MS);
  assert.deepEqual([r.active, r.activeDev, G.isPresser(r, 'd1')], [null, '', false]);
  G.buzz(r, 'A', T + 9000, 'd2');
  assert.deepEqual([G.isPresser(r, 'd2'), G.isPresser(r, 'd1')], [true, false]);
});

test('ห้องเก่าที่ไม่มีเครื่องที่กดไว้: ไม่จำกัดผู้กด (พฤติกรรมเดิม) จนกว่าจะขึ้นข้อใหม่', () => {
  const r = started();
  G.buzz(r, 'A', T, 'd1');
  const legacy = JSON.parse(JSON.stringify(r));
  delete legacy.activeDev;
  const m = G.migrate(legacy);
  assert.equal(m.activeDev, '');
  assert.deepEqual([G.isPresser(m, 'd1'), G.isPresser(m, 'd2'), G.buzz(m, 'A', T + 1, 'd2')], [true, true, 'ok']);
});

test('คะแนน: มุมมอง Admin บอกแต้มที่จะได้ตอนนี้, ผู้เล่นรู้แต้มที่ได้เฉพาะช่วงป้ายผลตัดสิน', () => {
  const r = started();
  const x = { live: none, now: T, previewUp: true, adminUp: true, audio: true, prep: undefined };
  assert.equal((G.view(r, 'admin', x) as { points: number }).points, 2);
  assert.equal((G.view(r, 'player', x) as { gain: number }).gain, 0);
  G.buzz(r, 'A', T); G.accept(r, T + 1);
  assert.equal((G.view(r, 'player', x) as { gain: number }).gain, 2);
  assert.equal((G.view(r, 'admin', x) as { points: number }).points, 2);
});

test('เวลาส่งเป็น "อีกกี่มิลลิวินาที" ไม่ใช่เวลาเต็ม', () => {
  const r = started();
  G.buzz(r, 'A', T);
  const a = G.view(r, 'admin', { live: none, now: T + 1200, previewUp: true, adminUp: true, audio: false, prep: undefined }) as { deadlineIn: number; teams: { coolIn: number }[] };
  assert.equal(a.deadlineIn, G.ANSWER_MS - 1200);
  G.decline(r, T + 2000);
  const b = G.view(r, 'admin', { live: none, now: T + 5000, previewUp: true, adminUp: true, audio: false, prep: undefined }) as { teams: { coolIn: number }[] };
  assert.equal(b.teams[0].coolIn, 15000 - 3000);
});

test('ห้องเต็ม: แข่งทีมสูงสุด 50 ทีม (ทีมเดิมกลับเข้าได้), แข่งเดี่ยวสูงสุด 200 คน', () => {
  const r = mk({ custom: true });
  for (let i = 0; i < G.MAX_TEAMS_CAP; i++) assert.equal((G.join(r, { fresh: true, nick: 'T' + i, dev: 'd' + i }, none) as { t: string }).t, 'joined');
  assert.deepEqual(G.join(r, { fresh: true, nick: 'extra', dev: 'dx', req: 'q' }, none), { t: 'roomfull', req: 'q' });
  assert.equal(r.teams.length, G.MAX_TEAMS_CAP);
  assert.equal((G.join(r, { name: 'T3', dev: 'd3b' }, none) as { t: string }).t, 'joined');
  const s = mk({ kind: 'solo' });
  for (let i = 0; i < G.MAX_PLAYER_DEVICES; i++) G.join(s, { fresh: true, nick: 'P' + i, dev: 'p' + i }, none);
  assert.equal(s.teams.length, G.MAX_PLAYER_DEVICES);
  assert.equal((G.join(s, { fresh: true, nick: 'late', dev: 'pz' }, none) as { t: string }).t, 'roomfull');
});

test('โทเคน Preview: สุ่มต่อห้อง, เทียบตรงตัวเท่านั้น, ส่งให้ Admin คนเดียว', () => {
  const a = mk(), b = mk();
  assert.match(a.pk, /^[0-9a-f]{32}$/);
  assert.notEqual(a.pk, b.pk);
  assert.deepEqual([G.keyOk(a, a.pk), G.keyOk(a, b.pk), G.keyOk(a, ''), G.keyOk(a, undefined), G.keyOk(a, null), G.keyOk(a, a.pk + '0'), G.keyOk(a, a.pk.slice(1))], [true, false, false, false, false, false, false]);
  const flipped = (a.pk[0] === '0' ? '1' : '0') + a.pk.slice(1);
  assert.equal(G.keyOk(a, flipped), false);
  const x = { live: new Set<string>(), now: T, previewUp: false, adminUp: true, audio: false, prep: undefined };
  const seen = (role: G.Role, r: G.Room) => JSON.stringify(G.view(r, role, x));
  const g = started();
  assert.deepEqual([JSON.parse(seen('admin', a)).pk, JSON.parse(seen('admin', g)).pk], [a.pk, g.pk]);
  for (const r of [a, g]) for (const role of ['preview', 'player'] as const) assert.equal(seen(role, r).includes(r.pk), false, role + ' ต้องไม่เห็นโทเคน');
});

test('โทเคน Preview: ห้องเก่าที่ไม่มีโทเคนได้โทเคนใหม่ตอน migrate และไม่เปลี่ยนซ้ำ', () => {
  const r = mk();
  const legacy = JSON.parse(JSON.stringify(r));
  delete legacy.pk;
  const m = G.migrate(legacy);
  assert.match(m.pk, /^[0-9a-f]{32}$/);
  const first = m.pk;
  assert.equal(G.migrate(m).pk, first);
  assert.equal(G.keyOk(m, first), true);
  legacy.pk = 'short';
  assert.match(G.migrate(legacy).pk, /^[0-9a-f]{32}$/);
});

test('คะแนนที่ Admin เห็น: ช่วงป้ายผลตัดสินแสดงแต้มที่เพิ่งให้ (2 ถ้าตอบถูกก่อนโชว์หมวด) ไม่ใช่แต้มของข้อถัดไป', () => {
  const r = started();
  const x = { live: new Set<string>(), now: T, previewUp: true, adminUp: true, audio: false, prep: undefined };
  const pts = () => (G.view(r, 'admin', x) as { points: number }).points;
  G.buzz(r, 'A', T);
  assert.equal(pts(), 2);
  G.accept(r, T + 1);
  assert.equal(r.phase, 'flash');
  assert.equal(pts(), 2);
  G.tick(r, T + 1 + G.FLASH_MS); G.tick(r, T + 1 + G.FLASH_MS + G.COUNTDOWN_NEXT_MS);
  assert.equal(pts(), 2);
  G.revealMode(r);
  assert.equal(pts(), 1);
  G.buzz(r, 'B', T + 9000);
  G.accept(r, T + 9001);
  assert.equal(pts(), 1);
});
