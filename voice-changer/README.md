# Voice changer

Talk and hear yourself come out as someone else. Live listen changes your voice as you speak; Record and Playback replay one take as any character.

Live page: https://treliasocial.github.io/hookline/voice-changer/

- `index.html` is the whole app in one file. It is built, so edit the files in `src/` instead.
- `src/engine.js` is the voice engine: pitch tracking, pitch-synchronous grains, effects, limiter. Characters are the `VOICES` table at the top.
- `src/src.html` is the screen, the character art and the controls.
- To rebuild: `cd src && python3 build.py`

The microphone needs https, so test changes on the live page or on localhost. Audio never leaves the device.
Test voice: LibriVox reading of The Age of Chivalry, public domain.
