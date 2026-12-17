import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { ART } from './views/art.js';

test('그림 목록의 파일이 모두 있다', () => {
  for (const art of ART) {
    for (const suffix of ['', '-mask', '-sm', '-sm-mask']) assert.ok(existsSync(new URL(`./assets/players/${art.id}${suffix}.webp`, import.meta.url)), art.id + suffix);
  }
});

test('그림마다 역할·나이대·손과 그림 안의 얼굴 위치가 있다', () => {
  for (const art of ART) {
    assert.ok(['hitter', 'catcher', 'pitcher'].includes(art.role), art.id);
    assert.ok(['young', 'prime', 'vet'].includes(art.age), art.id);
    assert.ok(['left', 'right'].includes(art.hand), art.id);
    const [cx, cy, r] = art.head;
    assert.ok(cx > 0 && cx < 1 && cy > 0 && cy < .6 && r > .05 && r < .4, art.id);
  }
});
