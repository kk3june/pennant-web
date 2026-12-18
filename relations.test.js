import test from 'node:test';
import assert from 'node:assert/strict';
import { createTeams } from './data.js';
import { MENTOR, autoMentors, canHaveMentor, growthBoost, menteeOf, mentorCandidates, mentorOf, setMentor } from './relations.js';
import { applyGameMorale, feudRound, reconcile } from './morale.js';
import { feudOf } from './relations.js';
import { trainRound, DEFAULT_TRAINING } from './training.js';

const all = club => [...club.hitters, ...club.pitchers];
const young = club => all(club).find(p => p.position && canHaveMentor(p));

test('멘토: 29세 이상 같은 쪽 선수 한 명이 유망주 한 명을 맡고, 사기가 좋으면 성장이 빨라지고 나쁘면 느려진다', () => {
  const [club] = createTeams();
  const kid = young(club);
  kid.age = 21;
  const vets = mentorCandidates(club, kid);
  assert.ok(vets.length && vets.every(v => v.age >= MENTOR.minAge && Boolean(v.position)));
  assert.equal(setMentor(club, kid, club.pitchers.find(p => p.age >= 29)?.id ?? 'x'), false, '투수는 타자를 맡지 않는다');
  const vet = vets[0];
  assert.ok(setMentor(club, kid, vet.id));
  assert.equal(mentorOf(club, kid), vet);
  assert.equal(menteeOf(club, vet), kid);
  const other = all(club).find(p => p !== kid && p.position && canHaveMentor(p));
  if (other) assert.ok(!mentorCandidates(club, other).includes(vet), '한 명만 맡는다');
  vet.mood = 80;
  assert.equal(growthBoost(club, kid), 1 + MENTOR.growth);
  vet.mood = 20;
  assert.ok(growthBoost(club, kid) < 1);
  // 실제 훈련 성장: 좋은 멘토가 붙은 쪽이 더 자란다.
  const grow = mood => {
    const [c] = createTeams();
    const k = young(c); k.age = 21;
    const v = mentorCandidates(c, k)[0]; v.mood = mood; setMentor(c, k, v.id);
    const progress = {};
    for (let i = 0; i < 144; i++) trainRound([c], { teamId: -1, plan: DEFAULT_TRAINING, seasonGames: 144, progress, random: () => 0.5 });
    return Object.values(progress[k.id]).reduce((a, b) => a + b, 0) + ['contact', 'power', 'eye', 'speed', 'steal'].reduce((a, key) => a + k[key], 0);
  };
  assert.ok(grow(80) > grow(20));
  // 유망주 기분은 멘토 쪽으로 끌려간다.
  vet.mood = 90; kid.mood = 40;
  const game = { winnerId: null, lineups: {}, removedHitters: {}, pitcherFaced: {}, batting: {}, events: [] };
  const change = applyGameMorale(club, game, 0).find(c => c.id === kid.id);
  assert.ok(change.delta > 0 && change.reasons.includes('멘토 격려'));
  const [cpu] = createTeams();
  autoMentors(cpu);
  assert.ok(all(cpu).filter(p => canHaveMentor(p)).some(p => mentorOf(cpu, p)), 'CPU 구단은 멘토를 알아서 붙인다');
});

test('불화: 주전 경쟁에서 밀려 불만인 선수와 그 자리 주전이 틀어지고, 둘 다 사기가 깎이며, 화해 면담이나 시간이 지나 풀린다', () => {
  const [club] = createTeams();
  const starter = club.hitters[0];
  const backup = club.hitters.find(p => p !== starter && !p.bench) ?? club.hitters[9];
  backup.position = starter.position;
  starter.apps = [true, true, true, true, true];
  backup.apps = [false, false, false, false, false];
  backup.mood = 35;
  const news = feudRound(club, () => 0);
  assert.equal(news[0]?.kind, 'feud');
  assert.equal(feudOf(club, backup), starter);
  assert.equal(feudOf(club, starter), backup);
  const game = { winnerId: null, lineups: {}, removedHitters: {}, pitcherFaced: {}, batting: {}, events: [] };
  assert.ok(applyGameMorale(club, game, 0).find(c => c.id === starter.id).reasons.includes('불화'));
  assert.equal(reconcile(club, backup, () => 0), true);
  assert.equal(feudOf(club, backup), null);
  assert.equal(reconcile(club, backup, () => 0), null, '불화가 없으면 면담할 것도 없다');
  // 시간이 지나면 저절로 풀린다.
  backup.mood = 35;
  feudRound(club, () => 0);
  assert.ok(feudOf(club, backup));
  let ended = [];
  for (let i = 0; i < 60 && !ended.length; i++) ended = feudRound(club, () => 0.99).filter(n => n.kind === 'feud-end');
  assert.equal(ended.length, 1);
  assert.equal(feudOf(club, backup), null);
});
