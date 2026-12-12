# Assets and how to rebuild

- Voice: ElevenLabs eleven_v3 free stock voices, Will (EN) and Liam (AR). Raw: assets/voice2; fitted: assets/voice/*-line*.mp3.
- Music: two beds from ElevenLabs sound effects (assets/music). The ElevenLabs Music API needs a paid plan.
- Sound effects: shut, launch, vortex, tiles, alarm from ElevenLabs; the rest Pixabay (assets/sfx/CREDITS.md).
- ElevenLabs free-plan output is non-commercial and asks for attribution.

Rebuild from promo/: `bash build/fit-voice.sh`, `node build/make.mjs`, `node build/render.mjs en` and `ar`
(set PUPPETEER_CORE and CHROME, see build/sheet.sh).
