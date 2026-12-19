// 화면 전체를 innerHTML로 갈아 끼우지 않고 바뀐 노드만 고친다.
// 그래서 펼친 <details>, 포커스, 열어 둔 선택 목록, 스크롤 위치가 다시 그려도 유지된다.
// data-replay가 붙은 요소는 내용이 바뀌면 통째로 새로 넣어 CSS 애니메이션이 처음부터 다시 재생되게 한다.

export function patch(root, html) {
  const doc = root.ownerDocument;
  if (!doc?.createElement) { root.innerHTML = html; return; }
  const template = doc.createElement('template');
  template.innerHTML = html;
  morphChildren(root, template.content);
}

function morphChildren(current, next) {
  const before = [...current.childNodes];
  const after = [...next.childNodes];
  after.forEach((node, i) => {
    const existing = before[i];
    if (!existing) current.appendChild(node);
    else if (!sameKind(existing, node)) current.replaceChild(node, existing);
    else morphNode(existing, node);
  });
  for (let i = after.length; i < before.length; i++) current.removeChild(before[i]);
}

function sameKind(a, b) {
  if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) return false;
  return a.nodeType !== 1 || a.getAttribute('data-key') === b.getAttribute('data-key');
}

function morphNode(current, next) {
  if (current.nodeType !== 1) {
    if (current.nodeValue !== next.nodeValue) current.nodeValue = next.nodeValue;
    return;
  }
  if (current.hasAttribute('data-replay')) {
    // 같은 투구·결과 장면은 설정을 바꿔도 재생 중인 노드를 유지한다.
    if (['field', 'line-score', 'result-commentary'].includes(next.getAttribute('class')) && current.getAttribute('class') === next.getAttribute('class') && current.getAttribute('data-replay') === next.getAttribute('data-replay')) return;
    if (current.outerHTML !== next.outerHTML) current.replaceWith(next);
    return;
  }
  if (current.isEqualNode(next)) {
    // 표시는 같아도 사용자가 바꿔 둔 입력값은 남아 있을 수 있다.
    const fields = 'input, select, textarea';
    const a = current.querySelectorAll(fields), b = next.querySelectorAll(fields);
    a.forEach((field, i) => syncFormState(field, b[i]));
  } else {
    syncAttributes(current, next);
    morphChildren(current, next);
  }
  syncFormState(current, next);
}

function syncAttributes(current, next) {
  // 사용자가 직접 펼치거나 접은 <details>는 그 상태를 그대로 둔다.
  const keep = name => name === 'open' && current.nodeName === 'DETAILS';
  for (const { name } of [...current.attributes]) {
    if (!next.hasAttribute(name) && !keep(name)) current.removeAttribute(name);
  }
  for (const { name, value } of [...next.attributes]) {
    if (current.getAttribute(name) !== value && !keep(name)) current.setAttribute(name, value);
  }
}

// 사용자가 한 번 조작한 입력은 속성이 아니라 현재 값으로 표시되므로 새 화면의 값으로 맞춘다.
function syncFormState(current, next) {
  if (current.nodeName === 'INPUT' && (current.type === 'radio' || current.type === 'checkbox')) {
    const checked = next.hasAttribute('checked');
    if (current.checked !== checked) current.checked = checked;
  } else if (current.nodeName === 'SELECT') {
    const chosen = [...next.querySelectorAll('option')].findIndex(o => o.hasAttribute('selected'));
    const index = Math.max(0, chosen);
    if (current.selectedIndex !== index) current.selectedIndex = index;
  } else if (current.nodeName === 'INPUT' || current.nodeName === 'TEXTAREA') {
    const value = next.getAttribute('value') ?? '';
    if (current.value !== value && current !== current.ownerDocument.activeElement) current.value = value;
  }
}
