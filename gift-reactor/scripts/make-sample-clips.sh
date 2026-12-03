#!/usr/bin/env bash
# Generates placeholder 1080x1920 reaction clips so the system can be tested end-to-end.
# Replace them with your real reaction videos (same file names, or edit config.json).
set -euo pipefail
cd "$(dirname "$0")/../clips"
FONT="${FONT:-$(fc-match -f '%{file}' 'DejaVu Sans:bold' 2>/dev/null || echo /usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf)}"
SCALE="${SCALE:-1}"  # SCALE=0.5 renders 540x960 for faster tests
W=$(awk "BEGIN{print int(1080*$SCALE/2)*2}"); H=$(awk "BEGIN{print int(1920*$SCALE/2)*2}")

make() { # name seconds color freq "big text" "small text"
  local name=$1 dur=$2 color=$3 freq=$4 big=$5 small=$6
  [ -f "$name" ] && [ -z "${FORCE:-}" ] && { echo "skip $name"; return; }
  ffmpeg -hide_banner -loglevel error -y \
    -f lavfi -i "color=c=${color}:s=${W}x${H}:r=30:d=${dur}" \
    -f lavfi -i "sine=frequency=${freq}:sample_rate=48000:duration=${dur}" \
    -vf "drawtext=fontfile=${FONT}:text='${big}':fontcolor=white:fontsize=h/12:x=(w-tw)/2:y=(h-th)/2-h/10:shadowx=4:shadowy=4,\
drawtext=fontfile=${FONT}:text='${small}':fontcolor=white@0.85:fontsize=h/30:x=(w-tw)/2:y=(h/2)+h/20,\
drawbox=x=0:y=ih-ih/40:w=iw*t/${dur}:h=ih/40:color=white@0.8:t=fill,fade=t=in:d=0.15,fade=t=out:st=$(awk "BEGIN{print $dur-0.25}"):d=0.25" \
    -af "volume=0.15,afade=t=out:st=$(awk "BEGIN{print $dur-0.3}"):d=0.3" \
    -c:v libx264 -preset veryfast -pix_fmt yuv420p -profile:v high -g 60 -c:a aac -b:a 128k -movflags +faststart -shortest "$name"
  echo "made $name"
}

make base_loop.mp4        8  0x1b1f3a 0   'GIFT REACTIONS'   'LIVE host + reaction overlay demo'
make t1_spark_a.mp4       3  0x2a9d8f 660 'SPARK'           'tier 1 · 1+ coins'
make t1_spark_b.mp4       3  0x219ebc 700 'SPARK!'          'tier 1 · variant B'
make t2_pop_a.mp4         5  0x8ac926 520 'POP'             'tier 2 · 10+ coins'
make t2_pop_b.mp4         5  0x52b788 560 'POP!'            'tier 2 · variant B'
make t3_wow_a.mp4         8  0xffb703 440 'WOW'             'tier 3 · 99+ coins'
make t3_wow_b.mp4         8  0xfb8500 470 'WOW!!'           'tier 3 · variant B'
make t4_big_a.mp4         12 0xe76f51 392 'BIG REACTION'    'tier 4 · 500+ coins'
make t5_huge_a.mp4        18 0xd62828 330 'HUGE'            'tier 5 · 1000+ coins'
make t6_legend_a.mp4      25 0x7209b7 262 'LEGENDARY'       'tier 6 · 5000+ coins · interrupts'
make goal_reached.mp4     10 0xf72585 523 'GOAL REACHED'    'community goal unlocked'
make battle_win_red.mp4   8  0xc1121f 600 'RED WINS'        'battle round won'
make battle_win_blue.mp4  8  0x0353a4 600 'BLUE WINS'       'battle round won'
make battle_win_gold.mp4  8  0xb08900 600 'GOLD WINS'       'battle round won'
make battle_tie.mp4       6  0x495057 500 'TIE'             'nobody wins this round'
make follow_thanks.mp4    3  0x3a86ff 880 'THANKS FOR THE FOLLOW' 'free reaction'
make likes_goal.mp4       4  0xff006e 784 'LIKE GOAL'       'free reaction'
