import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = dir => readFileSync(new URL('../' + dir + '/spin-speak-v1/volume-v3.js', import.meta.url), 'utf8');
const script = source('workbench-ui');
const { calibrate, countVoice } = vm.runInNewContext(
  script.slice(script.indexOf('  function calibrate('), script.indexOf('  function sample(')) +
  '\n({calibrate, countVoice})'
);

function round(level, ambient) {
  return { ...calibrate(ambient,level), voiced:0, below:0, inRange:0, streak:0, level:-Infinity };
}

test('the classroom ships the same volume logic as the maintained source', () => {
  assert.equal(source('public/workbench-v6'), script);
});

test('early speech does not recalibrate the room, and noisy rooms keep all three levels reachable', () => {
  const mixed = [...Array(25).fill(-56), ...Array(75).fill(-20)];
  assert.deepEqual(calibrate(mixed,2),calibrate([-56],2));
  for (const ambient of [-70,-53,-43,-39,-36,-32]) {
    const soft = calibrate([ambient],0);
    assert.ok(soft.high - soft.low >= 10);
    assert.ok(calibrate([ambient],2).low <= -28);
  }
  for (const [level, db] of [[0,-29],[1,-26],[2,-28]]) {
    const take = round(level,[-37]);
    for (let i=0;i<10;i++) countVoice(take,db);
    assert.equal(take.inRange,10);
  }
});

test('a brief noise or the room tone during the ending pause does not dilute a reading', () => {
  const take = round(2,[-60]);
  countVoice(take,-15);
  countVoice(take,-60);
  assert.equal(take.voiced,0);
  for (let i=0;i<16;i++) countVoice(take,-26);
  assert.equal(take.inRange,16);
  for (let i=0;i<86;i++) countVoice(take,i===55 ? -21 : -44);
  assert.equal(take.voiced,16);
  assert.equal(take.inRange,16);
});

test('a child can lower their volume after starting too loud', () => {
  const take = round(0,[-61]);
  for (let i=0;i<5;i++) countVoice(take,-16);
  for (let i=0;i<15;i++) countVoice(take,take.high-3);
  assert.equal(take.inRange,15);
  assert.equal(take.voiced,20);
});
