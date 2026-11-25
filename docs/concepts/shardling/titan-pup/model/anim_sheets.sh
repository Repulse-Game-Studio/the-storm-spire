#!/bin/bash
# Review sheets and GIFs of every clip, into anim_sheets/ (run after export_shardling.py has written
# shardling.blend). Needs ImageMagick. Usage: BLENDER=/path/to/blender ./anim_sheets.sh [scratch dir]
M="$(cd "$(dirname "$0")" && pwd)"; T="${1:-$(mktemp -d)}"; mkdir -p "$T/f" "$M/anim_sheets"
BLENDER="${BLENDER:-blender}"
render() {  # view, width, height, jobs "clip:frame ..." -> $T/f/<clip>_<frame>.png
  local J=(); for j in $4; do J+=("$j:$T/f/${j%%:*}_${j##*:}.png"); done
  "$BLENDER" -b "$M/shardling.blend" --python "$M/anim_render.py" -- "$1" "$2" "$3" "${J[@]}" 2>&1 | grep -q "^rendered" || { echo "render failed: $4"; exit 1; }
}
sheet() {   # name, "label=clip:frame ..."
  local args=() jobs=""
  for e in $2; do jobs="$jobs ${e#*=}"; done
  render "${VIEW:-hero}" 420 460 "$jobs"
  for e in $2; do j=${e#*=}; args+=(-label "${e%%=*}  (${j%%:*} f${j##*:})" "$T/f/${j%%:*}_${j##*:}.png"); done
  montage "${args[@]}" -tile x1 -geometry +2+2 -background '#0b0e18' -fill '#9fd8ff' -pointsize 15 "$M/anim_sheets/$1.png"
}
gif() {     # name, "clip:last ..." (played in order, every frame = 30 fps)
  local jobs="" files=()
  for e in $2; do c=${e%%:*}; n=${e##*:}; for ((f=0; f<n; f+=1)); do jobs="$jobs $c:$f"; files+=("$T/f/${c}_$f.png"); done; done
  render "${VIEW:-hero}" 300 330 "$jobs"
  convert -delay 3.33 -loop 0 "${files[@]}" -colors 48 -layers Optimize "$M/anim_sheets/$1.gif"
}
sheet emerge "start=emerge:0 rising=emerge:5 out=emerge:9 overshoot=emerge:12 squash=emerge:17 rest=emerge:21"
sheet chase "rest=chase:0 hop_1=chase:7 left_punch=chase:10 between=chase:15 right_punch=chase:22 loop=chase:30"
sheet hit "rest=hit:0 f1=hit:1 recoil=hit:2 f4=hit:4 f6=hit:6 end=hit:7.5"
sheet fuse "rest=fuse:0 upright=fuse:8 f15=fuse:15 f22=fuse:22 f27=fuse:27 swollen=fuse:30"
VIEW=wide sheet burst "rest=burst:0 swell=burst:3 pop=burst:5 core_out=burst:8 f12=burst:12 end=burst:18"
gif emerge "emerge:21"; gif chase "chase:30"; gif hit "hit:8 chase:10"; gif fuse "fuse:30"; VIEW=wide gif burst "burst:18"
VIEW=wide gif all "emerge:21 chase:30 hit:8 chase:30 fuse:30 burst:18"
ls -la "$M/anim_sheets"
