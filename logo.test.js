import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createTeams } from './data.js';
import { CLUB_EN, clubMark, clubPrimary } from './views/logo.js';

test('모든 구단의 로고가 마스코트 그림과 구단 색·영문 이름을 쓰고, 이니셜은 서로 다르다', () => {
  for (const club of createTeams()) {
    const [name] = CLUB_EN[club.id];
    const primary = clubPrimary(club), mark = clubMark(club);
    assert.match(primary, new RegExp(`aria-label="${club.name} 로고"`));
    assert.ok(primary.includes(`>${name}</text>`) && primary.includes(club.color));
    assert.ok(primary.includes(`assets/mascots/${club.id}.webp`) && existsSync(`assets/mascots/${club.id}.webp`), `${club.name} 마스코트 그림`);
    assert.ok(mark.includes(`>${name[0]}</text>`) && mark.includes(`fill="${club.color}"`));
    assert.doesNotMatch(primary + mark, /undefined/);
  }
  // 모자 이니셜이 구단마다 달라야 작은 자리에서 구분된다.
  assert.equal(new Set(CLUB_EN.map(([name]) => name[0])).size, CLUB_EN.length);
});
