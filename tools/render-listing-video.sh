#!/usr/bin/env bash
# Renders the CreditLine Chrome Web Store listing video, 1280x720, from the
# recorder's clips and Owen's own takes, to the shot list in
# docs/listing-video/script.md.
#
#   tools/render-listing-video.sh
#   SHEET=0 tools/render-listing-video.sh     # without the Sheet shot
#   CLIPS=DIR RAW=DIR OUT=DIR tools/render-listing-video.sh
#
# Inputs (nothing here is committed):
#   $CLIPS  ~/Videos/creditline-listing/clips/  from tools/record-listing.mjs:
#           pexels.mp4, commons.mp4, downloads.mp4, meta.mp4 (unsplash.mp4 is the
#           stand-in when there's no menu take), and results.json, whose marks
#           (seconds into each clip) give the in-points.
#   $RAW    ~/Videos/creditline-listing/raw/  Owen's Spectacle takes, any
#           extension: menu.* (right-click, Log this image, the toast) and
#           sheet.* (the new row in his Sheet). Spectacle films the whole
#           screen; MENU_BOX and SHEET_BOX crop it (below).
# Writes $OUT/creditline-listing-1280x720.mp4 (default OUT is
# ~/Videos/creditline-listing) and $OUT/frames/, one frame from the middle of
# every shot, named by its time in the video.
#
# The Sheet shot is the only place the Sheet appears, so it can be cut
# (SHEET=0) when the Sheet is retired. SHEET=auto (default) keeps it when
# raw/sheet.* exists.
#
# In-points for Owen's takes (seconds into the file): MENU_IN is about 1 s
# before his right-click; SHEET_IN is when the row is in view. Spectacle's
# "Recording" notice covers a corner for the first few seconds, so start after
# it. Crops are x,y,w,h as fractions of the frame: keep the address bar of the
# Sheet out (its ID is in it) and the taskbar out of both.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BASE="$HOME/Videos/creditline-listing"
CLIPS="${CLIPS:-$BASE/clips}"
RAW="${RAW:-$BASE/raw}"
OUT="${OUT:-$BASE}"
WORK="$OUT/.render-work"
SHEET="${SHEET:-auto}"
MENU_IN="${MENU_IN:-5}"
MENU_BOX="${MENU_BOX:-0,0,1,1}"
SHEET_IN="${SHEET_IN:-5}"
SHEET_BOX="${SHEET_BOX:-0,0.12,1,0.82}"
W=1280; H=720; FPS=25
INK=0x1E2226; LIMESTONE=0xF4F1EA; SAGE_LIGHT=0xA9CDB2

FONT="${CAPTION_FONT:-$(fc-match -f '%{file}' 'Inter:style=Medium')}"
CAPTION_SIZE=32

command -v ffmpeg >/dev/null || { echo "ffmpeg is needed" >&2; exit 1; }
command -v rsvg-convert >/dev/null || { echo "rsvg-convert (librsvg) is needed for the cards" >&2; exit 1; }
[ -f "$FONT" ] || { echo "caption font not found: $FONT (set CAPTION_FONT)" >&2; exit 1; }

missing=()

find_clip() { # find_clip DIR NAME -> the first DIR/NAME.* or nothing
  [ -d "$1" ] || return 0
  find "$1" -maxdepth 1 -type f -name "$2.*" ! -name '*.png' ! -name '*.json' 2>/dev/null | sort | head -1
}

# mark SHOT KEY DEFAULT: a time from the recorder's results.json
mark() {
  node -e '
    const fs = require("fs"); const [file, shot, key, dflt] = process.argv.slice(1);
    let v; try { const r = JSON.parse(fs.readFileSync(file, "utf8")).find((x) => x.shot === shot); v = r && r.marks && r.marks[key]; } catch (e) {}
    console.log(v == null ? dflt : v);' "$CLIPS/results.json" "$1" "$2" "$3"
}
calc() { awk "BEGIN{v=$1; if (v<0) v=0; printf \"%.2f\", v}"; }

# ---------- cards ----------

make_cards() {
  mkdir -p "$WORK"
  rsvg-convert -w 620 "$ROOT/brand/master/creditline-wordmark-dark.svg" -o "$WORK/wordmark.png"
  local t1="$WORK/title-1.txt" e1="$WORK/end-1.txt" e2="$WORK/end-2.txt"
  printf '%s' "Right-click a photo. Keep its credit." > "$t1"
  printf '%s' "Photographer, license and source, saved with every image." > "$e1"
  printf '%s' "Add CreditLine to Chrome" > "$e2"
  local dt="drawtext=fontfile='$FONT':fontcolor=$LIMESTONE:x=(w-text_w)/2"
  ffmpeg -nostdin -hide_banner -loglevel error -y -f lavfi -i "color=c=$INK:s=${W}x${H}" -i "$WORK/wordmark.png" \
    -filter_complex "[0][1]overlay=x=(W-w)/2:y=(H-h)/2-70,$dt:textfile='$t1':fontsize=38:y=470" -frames:v 1 "$WORK/title.png"
  ffmpeg -nostdin -hide_banner -loglevel error -y -f lavfi -i "color=c=$INK:s=${W}x${H}" -i "$WORK/wordmark.png" \
    -filter_complex "[0][1]overlay=x=(W-w)/2:y=(H-h)/2-90,$dt:textfile='$e1':fontsize=32:y=440,drawtext=fontfile='$FONT':fontcolor=$SAGE_LIGHT:x=(w-text_w)/2:textfile='$e2':fontsize=36:y=510" \
    -frames:v 1 "$WORK/end.png"
}

# ---------- one shot ----------

# shot OUTFILE SOURCE IN DURATION CROP CAPTION CAPTION_POS
#   SOURCE: card:title | card:end | a file
#   CROP (recorder clips, 1280x800): page = the middle 720 lines, top, bottom
#         (keeps the toast), toast = the bottom-right corner at 1.5x;
#         box:x,y,w,h = fractions of the frame, fitted (Owen's takes)
shot() {
  local out=$1 src=$2 in=$3 dur=$4 crop=$5 caption=$6 pos=${7:-bottom}
  local input fit
  if [[ $src == card:* ]]; then
    input=(-loop 1 -framerate $FPS -t "$dur" -i "$WORK/${src#card:}.png")
    fit="setsar=1,fade=t=in:st=0:d=0.4,fade=t=out:st=$(calc "$dur-0.4"):d=0.4"
  else
    input=(-ss "$in" -i "$src")
    case $crop in
      page)   fit="crop=1280:720:0:40" ;;
      top)    fit="crop=1280:720:0:0" ;;
      bottom) fit="crop=1280:720:0:80" ;;
      toast)  fit="crop=854:480:426:320,scale=$W:$H" ;;
      box:*)  IFS=, read -r bx by bw bh <<< "${crop#box:}"
              fit="crop=iw*$bw:ih*$bh:iw*$bx:ih*$by,scale=$W:$H:force_original_aspect_ratio=decrease,pad=$W:$H:(ow-iw)/2:(oh-ih)/2:color=$INK" ;;
      *) echo "unknown crop $crop" >&2; exit 1 ;;
    esac
    # hold the last frame if the clip runs out before the shot ends
    fit="$fit,setsar=1,fps=$FPS,tpad=stop_mode=clone:stop_duration=$dur"
  fi

  local vf="$fit,format=yuv420p"
  if [ -n "$caption" ]; then
    # Wrapped, then a band and one centred drawtext per line (drawtext's own
    # multi-line centring draws a missing-glyph box at line breaks in ffmpeg 8).
    local pitch=$((CAPTION_SIZE + 12)) pad=18 lines=() i y0
    mapfile -t lines < <(printf '%s' "$caption" | fold -s -w 60 | sed 's/ *$//')
    local band=$(( ${#lines[@]} * pitch - 12 + 2 * pad ))
    if [ "$pos" = top ]; then y0=32; else y0="ih-$band-32"; fi
    vf="$vf,drawbox=x=0:y=$y0:w=iw:h=$band:color=$INK@0.75:t=fill"
    for i in "${!lines[@]}"; do
      printf '%s' "${lines[$i]}" > "$out.$i.txt"
      vf="$vf,drawtext=fontfile='$FONT':textfile='$out.$i.txt':fontsize=$CAPTION_SIZE:fontcolor=$LIMESTONE:y_align=font:x=(w-text_w)/2:y=${y0/ih/h}+$pad+$((i * pitch))"
    done
  fi

  ffmpeg -nostdin -hide_banner -loglevel error -y "${input[@]}" -t "$dur" -vf "$vf" -an \
    -c:v libx264 -preset medium -crf 18 -r $FPS -pix_fmt yuv420p "$out"
}

# ---------- the shot list (script.md, "Shots") ----------

rm -rf "$WORK"; mkdir -p "$WORK" "$OUT/frames"
rm -f "$OUT"/frames/*.png
make_cards

LIST=()
add() { LIST+=("$1|$2|$3|$4|$5|$6"); }   # SOURCE|IN|DUR|CROP|CAPTION|POS

add card:title 0 4 card "" ""

menu=$(find_clip "$RAW" menu)
if [ -n "$menu" ]; then
  add "$menu" "$MENU_IN" 3.5 "box:$MENU_BOX" "Right-click a photo, then Log this image." bottom
  add "$menu" "$(calc "$MENU_IN+3.5")" 4.5 "box:$MENU_BOX" "CreditLine reads who took it and its license." top
else
  missing+=("raw/menu.* (Owen's right-click take): shot 2 used the recorder's toolbar-button clip instead")
  u=$(find_clip "$CLIPS" unsplash)
  if [ -n "$u" ]; then
    add "$u" "$(calc "$(mark unsplash toast 3.8)-1.2")" 7 bottom "CreditLine reads who took it and its license." top
  else
    missing+=("clips/unsplash.mp4: shot 2 left out")
  fi
fi

p=$(find_clip "$CLIPS" pexels)
if [ -n "$p" ]; then
  add "$p" "$(calc "$(mark pexels toast 3.8)-1.0")" 6 toast "Pexels too: photographer and license, read for you." top
else
  missing+=("clips/pexels.mp4: shot 3 left out")
fi

c=$(find_clip "$CLIPS" commons)
if [ -n "$c" ]; then
  review=$(mark commons review 3.0); save=$(mark commons save 7.9)
  add "$c" "$(calc "$review-1.0")" "$(calc "$save-$review+1.3")" top "On other sites, it reads the license the page states..." bottom
  add "$c" "$(calc "$save+0.3")" 5 bottom "...and you check it before anything is saved." top
else
  missing+=("clips/commons.mp4: shots 4 and 5 left out")
fi

d=$(find_clip "$CLIPS" downloads)
[ -n "$d" ] && add "$d" 0.5 4.5 top "The image lands in Downloads, named to match..." bottom || missing+=("clips/downloads.mp4: shot 6 left out")
m=$(find_clip "$CLIPS" meta)
[ -n "$m" ] && add "$m" 0.5 5.5 top "...with a .meta.json record of its credit beside it." bottom || missing+=("clips/meta.mp4: shot 7 left out")

sheet=$(find_clip "$RAW" sheet)
if [ "$SHEET" != 0 ] && [ -n "$sheet" ]; then
  add "$sheet" "$SHEET_IN" 6 "box:$SHEET_BOX" "Each capture is also a row in your own Google Sheet." bottom
elif [ "$SHEET" = 1 ]; then
  echo "SHEET=1 but no $RAW/sheet.*" >&2; exit 1
elif [ "$SHEET" != 0 ]; then
  missing+=("raw/sheet.* (Owen's Sheet take): shot 8 left out")
fi

add card:end 0 6 card "" ""

# ---------- render ----------

list="$WORK/concat.txt"; : > "$list"
t=0; n=0
for line in "${LIST[@]}"; do
  IFS='|' read -r src in dur crop caption pos <<< "$line"
  n=$((n + 1))
  seg=$(printf '%s/shot-%02d.mp4' "$WORK" "$n")
  shot "$seg" "$src" "$in" "$dur" "$crop" "$caption" "$pos"
  echo "file '$seg'" >> "$list"
  mid=$(calc "$t+$dur/2")
  ffmpeg -nostdin -hide_banner -loglevel error -y -ss "$(calc "$dur/2")" -i "$seg" -frames:v 1 \
    "$(printf '%s/frames/%02d-at-%ss.png' "$OUT" "$n" "$mid")"
  t=$(calc "$t+$dur")
done
final="$OUT/creditline-listing-1280x720.mp4"
ffmpeg -nostdin -hide_banner -loglevel error -y -f concat -safe 0 -i "$list" -c copy -movflags +faststart "$final"
rm -rf "$WORK"

printf '%s  %.2f s  (planned %s s, %d shots)\n' "$final" \
  "$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$final")" "$t" "$n"
echo "frames: $OUT/frames/"
if [ ${#missing[@]} -gt 0 ]; then
  echo "missing:"; printf '  - %s\n' "${missing[@]}"
fi
