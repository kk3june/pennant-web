"""선수 그림 대량 생성: python3 scripts/generate-art.py [--dry-run]

Codex CLI(ChatGPT 로그인)의 이미지 생성으로 art-src/에 원본을 만든다. 이미 있는 그림은 건너뛴다.
얼굴형·머리·표정·체격·자세를 항목마다 따로 해시해 고르므로 같은 조합이 거의 나오지 않는다.
파일 이름이 역할과 나이대를 담는다: <h|c|p>-<y|p|v><번호>[l]  (y ≤24세, p 25~30세, v ≥31세, l 왼손 투수)
손으로 쓴 그림 목록은 scripts/generate-art.sh에 있다. 생성 뒤에는 uv run scripts/player-art.py.
"""
import hashlib
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

SRC = Path(__file__).resolve().parents[1] / 'art-src'
REFERENCE = 'h-slugger.png'
PARALLEL = 6

# 만들 그림 수: (역할, 나이대) → 장수
PLAN = {('h', 'y'): 11, ('h', 'p'): 20, ('h', 'v'): 10, ('c', 'y'): 2, ('c', 'p'): 2, ('c', 'v'): 2,
        ('p', 'y'): 6, ('p', 'p'): 8, ('p', 'v'): 9}
LEFTIES = 5  # 투수 중 왼손으로 던지는 그림 수

AGES = {'y': [19, 20, 21, 22, 23, 24], 'p': [25, 26, 27, 28, 29, 30], 'v': [31, 32, 33, 34, 35, 36, 38]}
BUILDS = ['lean wiry build', 'medium athletic build', 'broad muscular build', 'tall lanky build', 'short stocky build',
          'heavy powerful build', 'compact quick build', 'tall broad-shouldered build']
FACES = ['round face', 'long narrow face', 'square jaw', 'sharp angular face', 'soft boyish face', 'wide face with high cheekbones',
         'oval face with a strong chin', 'rugged face with a crooked nose', 'gentle face with droopy eyes', 'fox-like narrow face']
EYES = ['sharp narrow eyes', 'big bright eyes', 'calm half-lidded eyes', 'intense glaring eyes', 'friendly crinkled eyes',
        'cat-like upturned eyes', 'heavy-browed deep-set eyes']
HAIR = {
    'y': ['short messy black hair', 'fluffy brown hair', 'neat black hair with bangs', 'spiky dark hair', 'dyed light brown hair',
          'short undercut black hair', 'wavy chestnut hair', 'buzz cut'],
    'p': ['short black hair', 'slicked-back dark hair', 'medium wavy brown hair', 'buzz cut', 'curly black hair', 'black hair tied in a short ponytail',
          'short reddish-brown hair', 'neat side-parted hair'],
    'v': ['short greying hair', 'salt-and-pepper hair', 'thinning short hair', 'buzz cut with grey sides', 'long dark hair tied back', 'short black hair']
}
EXTRAS = {'y': ['', '', 'a band-aid on his nose', 'freckles', '', 'eye black under his eyes'],
          'p': ['', 'light stubble', 'a short goatee', '', 'eye black under his eyes', 'a small scar on his chin', 'sport glasses'],
          'v': ['a full beard', 'a thick mustache', 'deep wrinkles', 'grey stubble', '', 'a goatee', 'crow\'s feet and a scar on his eyebrow']}
MOODS = ['confident grin', 'cool expressionless look', 'fierce determined glare', 'cheerful open smile', 'smug half smile', 'serious focused frown',
         'shouting with excitement', 'calm gentle smile', 'grimacing with effort']
POSES = {
    'h': ['in a batting stance with the wooden bat held high behind his ear', 'finishing a powerful swing with the bat wrapped around his back',
          'resting the wooden bat on his shoulder', 'pointing the wooden bat toward the viewer', 'tightening his batting gloves with the bat under his arm',
          'sprinting forward out of the batter\'s box', 'diving forward with a brown glove stretched out to catch a ball',
          'throwing a white baseball from the outfield with his arm fully extended', 'crouched in a fielding stance with a brown glove open low',
          'leaping to catch a high ball with a brown glove raised overhead', 'swinging the wooden bat level through the zone',
          'holding the wooden bat upright in front of his face and staring past it', 'flipping his bat away after a big hit and pointing up',
          'squared around to bunt with the bat held horizontally'],
    'c': ['catcher helmet worn backwards, mask pushed up, crouching with a brown catcher mitt held up as a target',
          'catcher helmet worn backwards, mask in one hand, pointing forward to direct the defense',
          'catcher helmet worn backwards, mask pushed up, springing up from a crouch to throw a white baseball'],
    'p': ['in a high leg-kick windup with both hands together at the chest', 'cocking his throwing arm back high behind his head with a white baseball',
          'at the moment of release with his throwing arm whipping forward toward the viewer', 'finishing his follow-through with his body bent forward',
          'standing in the set position peering over a brown glove held at his chest', 'gripping a white baseball near his face showing the grip',
          'wiping sweat from his brow with his forearm', 'pounding a white baseball into his brown glove', 'bent low in a sidearm delivery']
}
COMMON = ('The {gear} and the baseball jersey are both one single vivid royal blue color (#1E50FF) with white piping; nothing else in the image is blue '
          '(eyes are dark brown or black, no blue accessories). No team name, no logo, no number. Match the art style of the attached reference image exactly: '
          'modern 2020s TV sports anime key-visual style, clean thin line art, crisp cel shading with soft gradient lighting. Background: one completely flat '
          'solid pure green (#00FF00) with no gradient, no shadow, no texture, no ground. No text, no speech bubbles, no borders, no watermark. '
          'Vertical 2:3 portrait composition, waist-up, the whole head and both hands inside the frame with margin on every side.')
ROLE_NAMES = {'h': 'position player', 'c': 'catcher', 'p': 'pitcher'}


def jobs():
    n = 0
    lefties = 0
    for (role, age), count in PLAN.items():
        for i in range(count):
            n += 1
            # 항목마다 따로 해시해 고르므로 항목끼리 함께 돌지 않는다.
            pick = lambda items, field: items[int(hashlib.md5(f'{field}:{n}'.encode()).hexdigest(), 16) % len(items)]
            lefty = role == 'p' and lefties < LEFTIES and n % 5 == 0
            lefties += lefty
            gear = 'catcher helmet, chest protector and shin guards' if role == 'c' else 'batting helmet' if role == 'h' and n % 3 else 'baseball cap'
            pose = pick(POSES[role], 'POSES[role]')
            if lefty:
                pose = pose.replace('his throwing arm', 'his LEFT throwing arm') + ', throwing LEFT-handed with the glove on his right hand'
            extra = pick(EXTRAS[age], 'EXTRAS[age]')
            prompt = (f'Fictional Korean professional baseball {ROLE_NAMES[role]}, {pick(AGES[age], 'AGES[age]')} years old, {pick(BUILDS, 'BUILDS')}, {pick(FACES, 'FACES')}, '
                      f'{pick(EYES, 'EYES')}, {pick(MOODS, 'MOODS')}, {pick(HAIR[age], 'HAIR[age]')} under a {gear}{", " + extra if extra else ""}, {pose}, dynamic pose.')
            yield f'{role}-{age}{i + 1:02d}{"l" if lefty else ""}', prompt, gear


def generate(job):
    name, prompt, gear = job
    if (SRC / f'{name}.png').exists():
        return name, 'skip'
    task = (f'Use your built-in image generation tool to generate ONE image and save it as {name}.png in the current directory. '
            f'Do not write any code and do not create any other files. Draw a clearly DIFFERENT original character from the reference '
            f'(different face shape, age, build, hair). Image prompt: {prompt} {COMMON.format(gear=gear)}')
    result = subprocess.run(['codex', 'exec', '--skip-git-repo-check', '-s', 'workspace-write', '--ephemeral', '-i', REFERENCE, '--', task],
                            cwd=SRC, capture_output=True, text=True, timeout=600)
    (SRC / f'{name}.log').write_text(result.stdout[-2000:] + result.stderr[-2000:])
    return name, 'ok' if (SRC / f'{name}.png').exists() else 'fail'


if __name__ == '__main__':
    todo = list(jobs())
    if '--dry-run' in sys.argv:
        for name, prompt, _ in todo:
            print(name, '|', prompt)
        sys.exit()
    with ThreadPoolExecutor(PARALLEL) as pool:
        for name, status in pool.map(generate, todo):
            print(name, status, flush=True)
