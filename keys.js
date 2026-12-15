// 경기 화면 키보드 단축키. 누른 키를 눌러야 할 버튼의 data-action으로 바꾼다.
// 입력 중이거나 보조키를 누른 상태, 버튼에 포커스가 있을 때의 Space·Enter는 브라우저 기본 동작에 맡긴다.
export const GAME_SHORTCUTS = [
  { keys: ['ArrowRight'], action: 'pitch', label: '→', title: '다음 공' },
  { keys: ['n', 'N'], action: 'step', label: 'N', title: '다음 타석' },
  { keys: [' '], action: 'auto', label: 'Space', title: '자동 관전' },
  { keys: ['d', 'D'], action: 'decision', label: 'D', title: '승부처로' }
];

export function shortcutFor(event, { inGame, dialogOpen }) {
  if (dialogOpen) return event.key === 'Escape' ? 'dialog-cancel' : null;
  if (!inGame || event.ctrlKey || event.metaKey || event.altKey) return null;
  const tag = event.target?.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || event.target?.isContentEditable) return null;
  if (tag === 'BUTTON' && (event.key === ' ' || event.key === 'Enter')) return null;
  return GAME_SHORTCUTS.find(s => s.keys.includes(event.key))?.action ?? null;
}
