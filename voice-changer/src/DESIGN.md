# DESIGN.md: Voice changer

## Direction
- Product: talk into your phone and hear yourself come out as someone else, live.
- Character: loud, rubbery, cheeky
- World: a moulded plastic toy from a 90s toy aisle: one big face, chunky coloured keys
- Mode: Operate (a toy you use one-handed)
- Moments: the face. It fills the stage and its mouth moves with the sound actually coming out
- Signature: every voice owns the whole stage colour; keys are miniature faces of the same characters

## Colour (flat only)
ink #1d1512, console #1d1512, white #ffffff, key edge = ink at depth. One stage colour per voice:
Overlord #8f1d2c, Chipmunk #f7ab2b, Robot #2560c4, Alien #74cdb9, Giant #586632, Ghost #27375a, Radio #ee5a36, Squad #f59fc2
Text on stage: white or ink, whichever passes 4.5:1.

## Type
Display Bowlby One (moulded toy lettering). Body and controls Rubik 400-700. Scale 14, 16, 20, 40-64.

## Space, shape, depth
4px base. Keys radius 18, console radius 28. Depth = a hard 5px lower edge that compresses on press. No blur shadows.

## Motion
Mouth follows output level (functional). Character change: 180ms pop. Keys press 80ms. Reduced motion: no pop, no bob.

## Never
Ban list applies. No gradients, glass, glow, emoji, fake numbers, existing film or cartoon characters, breathing-mask sounds.
Exception: eight stage colours, one at a time, because the colour is the voice.

## Controls
Three equal keys, never disabled: Live listen (white), Record (coral), Playback (white). The active one reads Stop. A key that cannot act yet says why in the status line.
