import assert from 'node:assert/strict';
import { test } from 'node:test';
import { computeImpact, formatRupiah, splitIncome } from '../src/money.js';

test('splitIncome 1.000.001 -> 600.000/200.000/100.000/100.001', () => {
  const s = splitIncome(1_000_001);
  assert.deepEqual(s, { uang_pokok: 600_000, dana_darurat: 200_000, dana_keinginan: 100_000, uang_dingin: 100_001 });
  const sum = s.uang_pokok + s.dana_darurat + s.dana_keinginan + s.uang_dingin;
  assert.equal(sum, 1_000_001);
});

test('splitIncome 1 -> 0/0/0/1', () => {
  assert.deepEqual(splitIncome(1), { uang_pokok: 0, dana_darurat: 0, dana_keinginan: 0, uang_dingin: 1 });
});

test('splitIncome 10.000.000 standard 60/20/10/10', () => {
  assert.deepEqual(splitIncome(10_000_000), { uang_pokok: 6_000_000, dana_darurat: 2_000_000, dana_keinginan: 1_000_000, uang_dingin: 1_000_000 });
});

test('computeImpact flags kurang and shortfall', () => {
  const r = computeImpact(
    { pokok: 600_000, darurat: 200_000, keinginan: 100_000, dingin: 100_001 },
    [{ name: 'Laptop', amount: 1_000_000, priority: 2, fund_source: 'pokok' }],
    1_000_000,
  );
  assert.equal(r.impact.pokok.status, 'kurang');
  assert.equal(r.impact.pokok.kurang, 400_000);
  assert.equal(r.impact.darurat.status, 'cukup');
  assert.equal(r.impact.darurat.sisa, 200_000);
  assert.equal(r.cash_on_hand_after, 0);
});

test('formatRupiah negative and positive', () => {
  assert.equal(formatRupiah(-400_000).replace(/\s/g, ' '), '-Rp 400.000');
  assert.equal(formatRupiah(12_480_000).replace(/\s/g, ' '), 'Rp 12.480.000');
});
