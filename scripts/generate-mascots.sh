#!/bin/zsh
# 구단 마스코트 그림 생성: scripts/generate-mascots.sh [구단 번호...] (저장소 루트에서 실행. Codex CLI에 ChatGPT로 로그인되어 있어야 한다)
# art-src/mascot-<번호>.png에 원본을 만든다(이미 있으면 건너뜀). 그다음 uv run scripts/mascot-art.py.
# 배경은 단색으로 칠해 뒤에서 걷어 낸다. 구단 색이 초록이면 자홍 배경을 쓴다.
cd "$(dirname "$0")/../art-src" || exit 1
STYLE="Original sports team mascot logo illustration in a bold modern sports-logo style: thick clean outlines in very dark navy (#10171C), flat colors with only one or two levels of simple cel shading, crisp vector-like edges. Limited palette: cream white (#F4F1E8), very dark navy (#10171C), and the team accent color given below; no other hues. Head and neck only, facing right in a three-quarter view, confident fierce expression, strong readable silhouette that still works when small. Completely original design that does not resemble any existing professional sports team logo. No text, no letters, no numbers, no shield, no circle or badge frame, no banner, no background shapes."
gen() { # 번호, 배경색, 설명
  [ -f mascot-$1.png ] || codex exec --skip-git-repo-check -s workspace-write --ephemeral -- "Use your built-in image generation tool to generate ONE image and save it as mascot-$1.png in the current directory. Do not write any code and do not create any other files. Image prompt: $3 $STYLE Background: one completely flat solid pure $2 with no gradient, no shadow, no texture. Square 1:1 composition with generous empty margin on every side." < /dev/null > mascot-$1.log 2>&1
}
MASCOT=(
  "A proud unicorn head with a long spiraling horn and a flowing windswept mane. Team accent color: violet (#9B6DFF) for the mane and horn shading."
  "A Greek titan warrior wearing a crested bronze-age helmet with cheek guards, strong jaw. Team accent color: sky blue (#7FD3FF) for the helmet crest and details."
  "A fierce eastern dragon head with long swept-back horns, whiskers and an open jaw showing fangs. Team accent color: emerald green (#2FBF71) for the scales and horns."
  "A peregrine falcon head with a dark navy hood over the crown and cheeks, a bold falcon tear-stripe below the eye, a short sharply hooked beak and sleek streamlined head, clearly a falcon or hawk and NOT an eagle (no white bald-eagle head, no large yellow eagle beak). Team accent color: orange (#F37321) for the eye ring, beak base and chest barring."
  "A jaguar head with rosette spots, pointed ears and bared fangs, clearly a jaguar not a tiger (rosettes, no stripes). Team accent color: red (#FF4D4D) for the rosettes and nose."
  "A charging buffalo (bison) head with heavy curved horns and a shaggy mane, steam from the nostrils. Team accent color: royal blue (#4466E0) for the mane shading and horn tips."
  "A Korean fortress gatehouse guardian: a stoic armored Joseon-era gate guard warrior helmet and face, with a traditional curved-roof gate tower silhouette behind. Team accent color: silver grey (#C5CCD3) for the armor and roof."
  "A velociraptor head with a long low snout, rows of sharp teeth and a sickle-claw foot raised beside it. Team accent color: gold (#D9B25A) for the stripes and claw."
  "A medieval European knight in a closed great helm with a cross-shaped visor slit and a flowing plume, the top of a kite shield with a simple cross at the shoulder; clearly a medieval knight, NOT a Greek or Spartan helmet and NOT a Korean soldier. Team accent color: wine red (#C0396B) for the plume and shield cross."
  "A snarling gray wolf head with pointed ears, bared fangs and a thick ruffled neck mane, fierce eyes. Team accent color: teal (#1FB0A6) for the fur shading and eyes."
)
BG=("green (#00FF00)" "green (#00FF00)" "magenta (#FF00FF)" "green (#00FF00)" "green (#00FF00)" "green (#00FF00)" "green (#00FF00)" "green (#00FF00)" "green (#00FF00)" "magenta (#FF00FF)")
for id in ${@:-0 1 2 3 4 5 6 7 8 9}; do gen $id "${BG[$((id + 1))]}" "${MASCOT[$((id + 1))]}" & done
wait
ls mascot-*.png
