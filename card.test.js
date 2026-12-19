import test from 'node:test';
import assert from 'node:assert/strict';
import { createTeams } from './data.js';

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { artOf, fullCard, gradeOf, miniCard, playerArt, styleOf } = await import('./views/card.js');
const clubs = createTeams();
const everyone = clubs.flatMap(club => [...club.hitters, ...club.pitchers]);

test('선수마다 역할에 맞는 그림이 정해지고 다시 불러도 같다', () => {
  for (const p of everyone) {
    const art = artOf(p);
    assert.equal(artOf(p), art);
    assert.equal(art.role, !p.position ? 'pitcher' : p.position === 'C' ? 'catcher' : 'hitter', p.name);
  }
  // 한 구단 안에서는 같은 그림이 거의 겹치지 않는다.
  for (const club of clubs) {
    const ids = [...club.hitters, ...club.pitchers].map(p => artOf(p).id);
    assert.ok(ids.length - new Set(ids).size <= 3, club.name);
  }
});

test('그림과 손이 다른 선수는 좌우를 뒤집는다', () => {
  const kit = clubs[0].kit;
  for (const p of everyone.slice(0, 40)) {
    const flipped = (p.hand === 'left') !== (artOf(p).hand === 'left');
    assert.equal(/class="art flip/.test(playerArt(p, kit)), flipped, p.name);
  }
});

test('등급은 종합 능력을 따르고 유형은 가장 튀는 능력을 따른다', () => {
  const hitter = { position: 'CF', contact: 60, power: 60, eye: 60, clutch: 60, speed: 60 };
  assert.equal(gradeOf(hitter), 'B');
  assert.equal(styleOf(hitter), '균형형');
  assert.equal(styleOf({ ...hitter, power: 90 }), '거포');
  assert.equal(gradeOf({ ...hitter, contact: 95, power: 95, eye: 90, clutch: 90, speed: 90 }), 'SS');
  assert.equal(gradeOf({ ...hitter, contact: 40, power: 40, eye: 40, clutch: 40, speed: 40 }), 'E');
  assert.equal(styleOf({ stuff: 88, control: 60, breaking: 60, composure: 60, stamina: 60 }), '파이어볼러');
});

test('카드에는 이름·등급·능력치와 구단 색 유니폼이 들어간다', () => {
  const club = clubs[0];
  const p = club.hitters[0];
  const card = fullCard(p, club);
  assert.match(card, new RegExp(`class="pcard g-${gradeOf(p).toLowerCase()}`));
  assert.ok(card.includes(p.name));
  assert.ok(card.includes(`--kit:${club.kit.jersey}`));
  assert.equal(card.match(/<div><b/g).length, 5);
  assert.match(miniCard(p, club), /data-action="card-open" data-id="t0h0"/);
  assert.match(miniCard(p, club), /-sm\.webp/);
  assert.doesNotMatch(card, /-sm\.webp/);
});

test('자유계약 선수 카드는 회색 연습복에 등번호가 없다', async () => {
  const { FREE_AGENT } = await import('./views/card.js');
  const p = clubs[0].hitters[0];
  const card = fullCard(p, FREE_AGENT);
  assert.ok(card.includes(`--kit:${FREE_AGENT.kit.jersey}`));
  assert.ok(card.includes('FA · '));
  assert.doesNotMatch(card, / · #\d/);
});

test('경기 화면: 투타 대결 띠에 두 선수 카드', async () => {
  const { createGame, stepGame } = await import('./sim.js');
  const { matchupBar } = await import('./views/game.js');
  const [home, away] = clubs;
  const game = createGame(home, away, { seed: 3 });
  stepGame(game, home, away);
  const event = game.events.at(-1);
  const bar = matchupBar(game, event, null);
  assert.equal(bar.match(/class="pcard mini chip/g).length, 2);
  assert.match(bar, /class="duel"/);
  assert.ok(bar.includes(`data-id="${event.batterId}"`));
  assert.ok(bar.includes(`data-id="${event.pitcherId}"`));
});

test('야구장 선수는 동작 그림 칸에 구단 유니폼 색을 칠해 그린다', async () => {
  const { playerSprite } = await import('./views/field.js');
  const club = clubs[0];
  const still = playerSprite(200, 161, club.kit, 'pitcher');
  assert.ok(still.includes('href="#athlete-0"'));
  assert.ok(still.includes(`color="${club.kit.jersey}"`) && still.includes(`fill="${club.kit.cap}"`));
  assert.equal(still.match(/class="spr-frame/g).length, 1, '가만히 있으면 한 칸');
  const moving = playerSprite(200, 161, club.kit, 'pitcher', '', null, null, { pitch: 0.45 });
  assert.equal(moving.match(/class="spr-frame/g).length, 6, '투구는 쉬는 칸과 동작 다섯 칸');
  assert.match(moving, /spr-on [\d.]+s 0\.45s/, '공을 놓는 칸은 릴리스 때 나온다');
  const lefty = playerSprite(200, 161, club.kit, 'pitcher', '', null, { hand: 'left' });
  assert.match(lefty, /scale\(-/, '왼손잡이는 좌우를 뒤집는다');
});

test('홈런에는 타자 그림이 사선 칸으로 끼어든다', async () => {
  const { scoringEffect } = await import('./views/field.js');
  const homer = { outcome: 'HR', runs: 1 };
  assert.match(scoringEffect(homer, '#123456', null, '<span class="art"></span>'), /class="fx-homer cut".*class="fx-cut"/s);
  assert.doesNotMatch(scoringEffect(homer, '#123456'), /fx-cut/);
});

test('승부처 컷인: 득점권 삼진은 투수, 끝내기는 타자', async () => {
  const { createGame } = await import('./sim.js');
  const { momentEffect } = await import('./views/field.js');
  const [home, away] = clubs;
  const game = createGame(home, away, { seed: 1 });
  const base = { offenseId: away.id, defenseId: home.id, batterId: away.hitters[0].id, pitcherId: home.pitchers[0].id, half: 'top', runs: 0, beforeBases: [null, null, null] };
  const k = { ...base, outcome: 'K', beforeBases: [null, 'x', null] };
  game.events = [k];
  assert.match(momentEffect(game, k, null, away.kit, home.kit), /STRIKE OUT!/);
  assert.match(momentEffect(game, { ...k, pitches: "SSC", beforeBases: ["x", null, null] }, null, away.kit, home.kit), /fx-strike.*루킹 삼진/);
  const single = { ...base, outcome: '1B', half: 'bottom', offenseId: home.id, defenseId: away.id, batterId: home.hitters[0].id, pitcherId: away.pitchers[0].id, runs: 1 };
  Object.assign(game, { events: [single], finished: true, winnerId: home.id });
  assert.match(momentEffect(game, single, null, home.kit, away.kit), /WALK-OFF!/);
  assert.match(momentEffect(game, { ...single, outcome: 'HR' }, null, home.kit, away.kit), /class="fx-homer cut"/);
});
