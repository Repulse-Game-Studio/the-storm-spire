#!/bin/bash
# Review sheets and GIFs of every clip, into anim_sheets/ (run after build_titan.py + anim_titan.py, Blender open
# with the blender-mcp add-on). Needs ImageMagick. Usage: ./anim_sheets.sh [scratch dir]
M="$(cd "$(dirname "$0")" && pwd)"; T="${1:-$(mktemp -d)}"; mkdir -p "$T/f" "$M/anim_sheets"
render() {  # view, width, height, jobs "clip:frame ..." -> $T/f/<clip>_<frame>.png
  local J=""; for j in $4; do J="$J('${j%%:*}',${j##*:},'$T/f/${j%%:*}_${j##*:}.png'),"; done
  (echo "JOBS=[$J]; VIEW='$1'; RES=($2,$3)"; cat "$M/anim_render.py") > "$T/run.py"
  python3 -I "$M/blender_socket.py" run "$T/run.py" | grep -q rendered || { echo "render failed: $4"; exit 1; }
}
sheet() {   # name, "label=clip:frame ..."
  local args=() jobs=""
  for e in $2; do jobs="$jobs ${e#*=}"; done
  render "${VIEW:-hero}" 420 500 "$jobs"
  for e in $2; do j=${e#*=}; args+=(-label "${e%%=*}  (${j%%:*} f${j##*:})" "$T/f/${j%%:*}_${j##*:}.png"); done
  montage "${args[@]}" -tile x1 -geometry +2+2 -background '#0b0e18' -fill '#9fd8ff' -pointsize 15 "$M/anim_sheets/$1.png"
}
gif() {     # name, "clip:last ..." (played in order, every 2nd frame = 15 fps)
  local jobs="" files=()
  for e in $2; do c=${e%%:*}; n=${e##*:}; for ((f=0; f<n; f+=2)); do jobs="$jobs $c:$f"; files+=("$T/f/${c}_$f.png"); done; done
  render "${VIEW:-hero}" 270 320 "$jobs"
  convert -delay 6.67 -loop 0 "${files[@]}" -colors 48 -layers Optimize "$M/anim_sheets/$1.gif"
}
peak() { case $1 in bolts) echo 11;; orb) echo 10;; clap) echo 10;; sweep) echo 14;; shards) echo 11;; skyfall) echo 14;; esac; }
last() { case $1 in bolts|clap) echo 33;; orb|shards) echo 30;; sweep|skyfall) echo 36;; esac; }
for k in bolts orb clap sweep shards skyfall; do
  sheet $k "windup_end=windup_$k:18 charge=charge_$k:15 fire_peak=fire_$k:$(peak $k) fire_end=fire_$k:$(last $k)"
  gif $k "windup_$k:18 charge_$k:30 fire_$k:$(last $k)"
done
sheet hit "start=hit:0 recoil=hit:3 back=hit:7 end=hit:12"
sheet overload "in=overload_in:5 slumping=overload_in:16 slumped=overload:0 loop=overload:30 out=overload_out:16 end=overload_out:24"
sheet idle_enraged "f0=idle_enraged:0 f15=idle_enraged:15 f35=idle_enraged:35 f60=idle_enraged:60 f85=idle_enraged:85 idle_f60=idle:60"
VIEW=wide sheet death "shudder=death:12 break=death:19 f26=death:26 f36=death:36 f50=death:50 end=death:75"
gif hit "hit:12"; gif overload "overload_in:24 overload:60 overload_out:24"; gif idle_enraged "idle_enraged:120"; VIEW=wide gif death "death:75"; gif idle "idle:120"
ls -la "$M/anim_sheets"
