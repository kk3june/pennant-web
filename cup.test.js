import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CupStore } from './cup.js';
import { createTeams } from './data.js';

test('같은 가상 구단끼리도 서버가 한 번의 공식 컵 경기를 계산한다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pennant-cup-'));
  try {
    const path = join(dir, 'cup.json');
    const store = new CupStore(path);
    const team = createTeams()[0];
    const entry = nickname => store.join({ nickname, teamId: team.id, lineup: team.hitters.slice(0, 9).map(player => player.id), pitcherId: team.pitchers[0].id, tactics: { batting: 'balanced', pitching: 'balanced', late: 'balanced', orders: { [team.hitters[0].id]: { scoring: 'contact', right: 'power' }, [team.pitchers[0].id]: { normal: 'attack' } } } });
    const a = entry('첫 구단주');
    const b = entry('둘째 구단주');
    assert.equal(JSON.stringify(store.snapshot()).includes(a.token), false);
    const match = store.match(a.token, b.club.id);
    assert.ok(Number.isInteger(match.homeScore));
    assert.ok(Number.isInteger(match.awayScore));
    assert.equal(store.snapshot().matches.length, 1);
    assert.equal(store.snapshot().clubs.reduce((sum, club) => sum + club.wins + club.losses + club.ties, 0), 2);
    assert.throws(() => store.match(b.token, a.club.id), /이미 공식 경기를/);
    assert.throws(() => store.match('invalid', a.club.id), /인증/);
    for (let i = 0; i < 12; i++) {
      const rival = entry(`추가 구단주 ${i}`);
      store.match(a.token, rival.club.id);
    }
    assert.equal(store.snapshot().matches.length, 13);
    assert.ok(store.snapshot().matches.some(item => item.id === match.id));
    assert.equal(new CupStore(path).snapshot().matches.length, 13);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
