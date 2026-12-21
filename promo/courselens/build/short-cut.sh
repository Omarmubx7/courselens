# 19 s result-first cut: still opening frame + segments of the clean (no music) master, fresh music bed on top.
set -e
cd "$(dirname "$0")/.."
# start:end in the master; the first entry is the audio under the opening still
SEGS="12.50:16.45 16.62:18.80 18.95:22.60 22.90:24.20 24.40:28.25 28.50:31.40"
HOOK=1.2
F="[0:v]scale=1080:1920,fps=30,format=yuv420p,setsar=1[v0];[1:a]atrim=11.55:12.45,asetpts=PTS-STARTPTS,apad,atrim=0:$HOOK,afade=t=in:d=0.02,aformat=sample_rates=48000:channel_layouts=stereo[a0];"
C="[v0][a0]"; n=1
for s in $SEGS; do a=${s%:*}; b=${s#*:}; d=$(node -e "console.log(($b-$a).toFixed(2))")
  F+="[1:v]trim=$a:$b,setpts=PTS-STARTPTS,fps=30,format=yuv420p,setsar=1[v$n];[1:a]atrim=$a:$b,asetpts=PTS-STARTPTS,afade=t=in:d=0.02,afade=t=out:st=$(node -e "console.log(($d-0.03).toFixed(2))"):d=0.03,aformat=sample_rates=48000:channel_layouts=stereo[a$n];"
  C+="[v$n][a$n]"; n=$((n+1)); done
ffmpeg -y -loglevel error -loop 1 -framerate 30 -t $HOOK -i build/short-hook.png -i build/short-master.mp4 -filter_complex "$F${C}concat=n=$n:v=1:a=1[v][a]" -map "[v]" -map "[a]" -c:v libx264 -crf 18 -c:a pcm_s16le build/short-voice.mov
LEN=$(ffprobe -v error -show_entries format=duration -of csv=p=0 build/short-voice.mov)
OUT=$(node -e "console.log(($LEN-1.5).toFixed(2))")
ffmpeg -y -loglevel error -i build/short-voice.mov -ss 40 -t $LEN -i .media/audio/bgm/bgm_002.wav -filter_complex "[0:a]asplit[s][k];[1:a]aresample=48000,volume=-9dB,afade=t=in:d=0.1,afade=t=out:st=$OUT:d=1.5[m];[m][k]sidechaincompress=threshold=0.03:ratio=3:attack=40:release=450[d];[s][d]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.8:level=false[a]" -map 0:v -map "[a]" -c:v copy -c:a aac -b:a 192k -ar 48000 -movflags +faststart out/courselens-promo-en-v11-short.mp4
rm build/short-voice.mov
