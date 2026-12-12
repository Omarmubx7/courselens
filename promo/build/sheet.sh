#!/bin/bash
# Review contact sheet: build/sheet.sh en OUTDIR
export PUPPETEER_CORE="C:/Users/omara/AppData/Local/npm-cache/_npx/702923228c2ce1e6/node_modules/puppeteer-core" CHROME="C:/Users/omara/.cache/hyperframes/chrome/chrome-headless-shell/win64-158.0.8127.107/chrome-headless-shell-win64/chrome-headless-shell.exe"
T=0,1.5,2.9,4.2,5.4,6.4,7.4,9.6,11.2,13.6,14.1,15.2,17.6,19.9,22.5,24.7,26.1,29.5
node build/render.mjs $1 --stills $T $2 || exit 1
A=(); for t in ${T//,/ }; do A+=(-i "$2/$1-$t.png"); done
F=""; for i in $(seq 0 17); do F+="[$i:v]scale=300:-1,pad=306:540[v$i];"; done
for i in $(seq 0 17); do F+="[v$i]"; done
ffmpeg -y -loglevel error "${A[@]}" -filter_complex "${F}concat=n=18:v=1,tile=6x3" -frames:v 1 "$2/sheet-$1.jpg"
