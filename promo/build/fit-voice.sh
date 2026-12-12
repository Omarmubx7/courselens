#!/bin/bash
# Trims dead air and nudges each raw clip (assets/voice2) into its slot -> assets/voice. Run from promo/.
SLOT=(0 4.6 5.45 1.8 1.75 4.2 4.2 2.4 3.7)
for l in en ar; do for i in 1 2 3 4 5 6 7 8; do
  ffmpeg -y -loglevel error -i assets/voice2/$l$i.mp3 -af "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.04:stop_periods=-1:stop_duration=0.3:stop_threshold=-40dB,loudnorm=I=-16:TP=-2:LRA=7,aresample=48000" assets/voice/tmp.wav
  d=$(ffprobe -v error -show_entries format=duration -of csv=p=0 assets/voice/tmp.wav)
  t=$(awk -v d=$d -v s=${SLOT[$i]} 'BEGIN{t=d/s; print (t>1)?t:1}')
  ffmpeg -y -loglevel error -i assets/voice/tmp.wav -af "atempo=$t" -b:a 192k assets/voice/$l-line$i.mp3
  echo "$l$i length=$d speed=$t"
done; done; rm assets/voice/tmp.wav
