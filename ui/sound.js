// 경기 효과음: 타격음, 미트 소리, 관중 함성. 소리 파일 없이 Web Audio로 만든다.
// 켜고 끄는 설정은 이 기기에만 남는다(localStorage). 브라우저는 사용자가 누른 뒤에야 소리를 내게 하므로 켜는 버튼에서 소리 장치를 연다.
const KEY = 'pennant-sound';
let ctx = null, noise = null;

function stored() {
  try { return globalThis.localStorage?.getItem(KEY) === 'on'; } catch { return false; }
}
let enabled = stored();

export const soundOn = () => enabled;

export function toggleSound() {
  enabled = !enabled;
  try { globalThis.localStorage?.setItem(KEY, enabled ? 'on' : 'off'); } catch { /* 저장할 수 없어도 이번 관전에는 적용된다 */ }
  if (enabled) device();
  return enabled;
}

function device() {
  const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  if (!Audio) return null;
  ctx ??= new Audio();
  if (ctx.state === 'suspended') ctx.resume();
  if (!noise) {
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  return ctx;
}

// 잡음 한 줄기: 필터를 거쳐 envelope 모양으로 커졌다 작아진다.
function burst(at, { type = 'bandpass', freq = 1000, q = 1, peak = 0.5, attack = 0.005, hold = 0, release = 0.1 }) {
  const source = ctx.createBufferSource();
  source.buffer = noise;
  const filter = ctx.createBiquadFilter();
  filter.type = type; filter.frequency.value = freq; filter.Q.value = q;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + attack);
  gain.gain.setValueAtTime(peak, at + attack + hold);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + attack + hold + release);
  source.connect(filter).connect(gain).connect(ctx.destination);
  source.start(at, Math.random());
  source.stop(at + attack + hold + release + 0.05);
}

function tone(at, { freq, to = freq, peak = 0.4, release = 0.12, type = 'sine' }) {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  osc.frequency.exponentialRampToValueAtTime(to, at + release);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(peak, at);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + release);
  osc.connect(gain).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + release + 0.02);
}

const SOUNDS = {
  // 나무 방망이: 짧고 높은 딱 소리와 낮은 울림
  crack: at => { burst(at, { type: 'highpass', freq: 1800, peak: 0.7, release: 0.05 }); tone(at, { freq: 900, to: 420, peak: 0.35, release: 0.07, type: 'triangle' }); },
  // 미트: 둔탁한 퍽 소리
  mitt: at => { burst(at, { type: 'lowpass', freq: 700, peak: 0.6, release: 0.08 }); tone(at, { freq: 140, to: 70, peak: 0.45, release: 0.1 }); },
  // 관중 함성: 크기(level 1~3)만큼 오래, 크게
  cheer: (at, level) => burst(at, { freq: 1100, q: 0.6, peak: 0.12 + level * 0.1, attack: 0.25, hold: 0.3 + level * 0.5, release: 0.9 + level * 0.3 }),
  // 아쉬움: 낮고 짧게 가라앉는 소리
  groan: at => burst(at, { freq: 380, q: 0.8, peak: 0.16, attack: 0.15, hold: 0.2, release: 0.7 })
};

// cues: 'crack@0.62,cheer:2@1.40'처럼 '소리[:크기]@시작(초, 1배속)' 목록. wall: 1배속 시간 → 실제로 기다릴 초.
export function playCues(cues, wall) {
  if (!enabled || !cues || !device()) return;
  const now = ctx.currentTime + 0.02;
  for (const cue of cues.split(',')) {
    const [name, at] = cue.split('@');
    const [kind, level] = name.split(':');
    SOUNDS[kind]?.(now + wall(Number(at)), Number(level ?? 1));
  }
}
