import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../src/guard.ts';

test('ผิด 4 ครั้งยังไม่ล็อก, ครั้งที่ 5 ล็อก 15 นาที', () => {
  let a: P.Attempt | undefined;
  for (let i = 0; i < 4; i++) { a = P.recordFail(a, 1000 + i); assert.equal(P.status(a, 1000 + i).locked, false); }
  a = P.recordFail(a, 2000);
  const s = P.status(a, 2000);
  assert.deepEqual(s, { locked: true, retryMs: P.LOCK_MS });
  assert.equal(P.status(a, 2000 + P.LOCK_MS - 1).locked, true);
  assert.equal(P.status(a, 2000 + P.LOCK_MS).locked, false);
});

test('ผิดไม่ครบแล้วทิ้งไว้เกิน 15 นาที เริ่มนับใหม่; หลังปลดล็อกเริ่มนับใหม่', () => {
  let a = P.recordFail(undefined, 0);
  a = P.recordFail(a, 1000);
  assert.equal(a.fails, 2);
  a = P.recordFail(a, P.LOCK_MS + 5000);
  assert.equal(a.fails, 1);
  let b: P.Attempt | undefined;
  for (let i = 0; i < 5; i++) b = P.recordFail(b, 100);
  b = P.recordFail(b, 100 + P.LOCK_MS + 1);
  assert.equal(b.fails, 1);
  assert.equal(P.status(b, 100 + P.LOCK_MS + 1).locked, false);
});

test('รายการที่หมดอายุถูกเก็บกวาด แต่รายการที่ยังล็อกอยู่ไม่ถูกลบ', () => {
  const locked = { fails: 0, first: 0, lockUntil: P.LOCK_MS };
  assert.equal(P.isStale(locked, P.LOCK_MS - 1), false);
  assert.equal(P.isStale({ fails: 2, first: 0, lockUntil: 0 }, P.LOCK_MS), true);
});
