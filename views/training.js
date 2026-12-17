import { FIELD_POSITIONS, POSITION_NAMES, fieldValue } from '../fielding.js';
import { state, team } from '../store.js';
import { FOCUS_RATE, INTENSITY, RATING_NAMES, TEAM_FOCUS, fastKeys, fieldKey, fieldXp, groupOf, isFieldKey, keyName, potentialRange, seasonXp } from '../training.js';

// 이번 시즌 훈련으로 오른 능력치 요약: { id: { key: n } }
export function seasonGains(filter = () => true) {
  const out = {};
  for (const g of state.training?.gains ?? []) if (filter(g)) { const row = out[g.id] ??= {}; row[g.key] = (row[g.key] ?? 0) + 1; }
  return out;
}

export const gainText = (p, row) => Object.entries(row ?? {}).sort((a, b) => b[1] - a[1]).map(([key, n]) => `${keyName(p, key)} +${n}`).join(' · ');

export function trainingRow(p) {
  const plan = state.training;
  const names = RATING_NAMES[groupOf(p)];
  const focus = plan.focus[p.id] ?? '';
  const potential = potentialRange(p, state.potentialSeen?.[p.id]);
  const sure = potential.high === potential.low;
  const progress = focus ? Math.round((plan.progress[p.id]?.[focus] ?? 0) * 100) : null;
  const perSeason = focus ? (isFieldKey(focus) ? fieldXp(p, focus.slice(6), plan) : seasonXp(p, focus, plan)) : null;
  const gains = gainText(p, seasonGains(g => g.id === p.id)[p.id]);
  return `<div class="training-row">
    <div class="training-who"><strong>${p.name}</strong><small>${p.position ?? '투수'} · ${p.age}세</small></div>
    <span class="potential${sure ? ` potential-${potential.high}` : ''}" title="${sure ? '코치 판단 확정' : '코치 판단 · 우리 팀에서 뛸수록 범위가 좁아집니다'}">잠재력 ${sure ? potential.high : `${potential.low}~${potential.high}`}</span>
    <small class="fast-keys">잘 느는 능력 · ${fastKeys(p).map(k => names[k]).join('·')}</small>
    <label class="training-focus">개인 훈련<select data-train-focus="${p.id}" aria-label="${p.name} 개인 훈련">
      <option value="">없음(고르게)</option><optgroup label="능력치">${Object.entries(names).map(([key, name]) => `<option value="${key}" ${focus === key ? 'selected' : ''}>${name} (${p[key]})</option>`).join('')}</optgroup>
      ${p.position ? `<optgroup label="수비">${FIELD_POSITIONS.map(pos => `<option value="${fieldKey(pos)}" ${focus === fieldKey(pos) ? 'selected' : ''}>${POSITION_NAMES[pos]} 수비 (${fieldValue(p, pos)})</option>`).join('')}</optgroup>` : ''}
    </select></label>
    ${focus ? `<div class="training-progress" title="다음 +1까지"><i style="width:${progress}%"></i></div><small>${keyName(p, focus)} 시즌당 약 +${perSeason.toFixed(1)}</small>` : ''}
    ${gains ? `<small class="training-gains">이번 시즌 ${gains}</small>` : ''}
  </div>`;
}

export function trainingPanel() {
  const plan = state.training;
  const mine = team(state.teamId);
  const buttons = (action, options, current) => `<div class="season-length" role="group">${Object.entries(options).map(([key, o]) => `<button data-action="${action}" data-value="${key}" class="${current === key ? 'selected' : ''}" aria-pressed="${current === key}">${o.name}</button>`).join('')}</div>`;
  return `<section class="panel"><div class="panel-heading"><div><p class="eyebrow">TEAM TRAINING</p><h2>팀 훈련</h2></div></div>
    ${buttons('training-team', TEAM_FOCUS, plan.team)}<p class="card-note">${TEAM_FOCUS[plan.team].note}</p>
    <h3>강도</h3>${buttons('training-intensity', INTENSITY, plan.intensity)}<p class="card-note">${INTENSITY[plan.intensity].note}</p>
    <p class="card-note">훈련은 매 경기일마다 쌓이고 능력치가 1씩 오릅니다. 어릴수록, 잠재력이 높을수록, 잘 느는 능력일수록 빨리 자랍니다. 시즌이 끝나면 나이에 따른 하락만 반영됩니다. 잠재력은 코치의 판단이라 처음엔 범위로 보이고, 우리 팀에서 뛸수록 좁아집니다.</p></section>
  <section class="panel"><div class="panel-heading"><div><p class="eyebrow">INDIVIDUAL</p><h2>개인 훈련</h2></div></div><p class="card-note">능력치를 고르면 그 능력치가 ×${FOCUS_RATE} 빨리 자랍니다.</p>
    <h3>타자</h3>${mine.hitters.map(trainingRow).join('')}
    <h3>투수</h3>${mine.pitchers.map(trainingRow).join('')}</section>`;
}
