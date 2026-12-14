import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../src/guard.ts';

function attempt(a: P.Attempt | undefined, now: number) {
  const r = P.reserve(a, now);
  return { r, a: r.allow ? r.next : a };
}

test('ลองได้ 5 ครั้ง ครั้งที่ 5 ล็อก 15 นาที ครั้งที่ 6 ถูกปฏิเสธ', () => {
  let a: P.Attempt | undefined;
  for (let i = 0; i < 4; i++) {
    const s = attempt(a, 1000 + i);
    assert.deepEqual([s.r.allow, s.r.last], [true, false]);
    a = s.a;
    assert.equal(P.status(a, 1000 + i).locked, false);
  }
  const fifth = attempt(a, 2000);
  assert.deepEqual([fifth.r.allow, fifth.r.last, fifth.r.retryMs], [true, true, P.LOCK_MS]);
  a = fifth.a;
  assert.deepEqual(P.status(a, 2000), { locked: true, retryMs: P.LOCK_MS });
  const sixth = attempt(a, 2001);
  assert.deepEqual([sixth.r.allow, sixth.r.retryMs], [false, P.LOCK_MS - 1]);
  assert.equal(P.status(a, 2000 + P.LOCK_MS - 1).locked, true);
  assert.equal(P.status(a, 2000 + P.LOCK_MS).locked, false);
});

test('คำขอที่ตามมาตอนถูกล็อกอยู่ไม่ทำให้ล็อกหลุดและไม่นับเป็นการลอง', () => {
  const locked: P.Attempt = { fails: 0, first: 1000, lockUntil: 1000 + P.LOCK_MS };
  for (let i = 1; i <= 50; i++) {
    const r = P.reserve(locked, 1000 + i);
    assert.equal(r.allow, false);
    assert.equal(r.next, locked);
  }
});

test('ลองไม่ครบแล้วทิ้งไว้เกิน 15 นาที เริ่มนับใหม่; หลังปลดล็อกเริ่มนับใหม่', () => {
  let a = attempt(undefined, 0).a;
  a = attempt(a, 1000).a;
  assert.equal(a?.fails, 2);
  a = attempt(a, P.LOCK_MS + 5000).a;
  assert.equal(a?.fails, 1);
  let b: P.Attempt | undefined;
  for (let i = 0; i < 5; i++) b = attempt(b, 100).a;
  const after = attempt(b, 100 + P.LOCK_MS + 1);
  assert.deepEqual([after.r.allow, after.a?.fails], [true, 1]);
  assert.equal(P.status(after.a, 100 + P.LOCK_MS + 1).locked, false);
});

test('ยิงพร้อมกัน 200 ครั้ง ได้ลองจริงแค่ 5 ครั้ง', () => {
  let a: P.Attempt | undefined;
  let allowed = 0;
  for (let i = 0; i < 200; i++) {
    const s = attempt(a, 5000);
    if (s.r.allow) allowed++;
    a = s.a;
  }
  assert.equal(allowed, P.MAX_FAILS);
});

test('รายการที่หมดอายุถูกเก็บกวาด แต่รายการที่ยังล็อกอยู่ไม่ถูกลบ', () => {
  const locked = { fails: 0, first: 0, lockUntil: P.LOCK_MS };
  assert.equal(P.isStale(locked, P.LOCK_MS - 1), false);
  assert.equal(P.isStale({ fails: 2, first: 0, lockUntil: 0 }, P.LOCK_MS), true);
});
