# HEARTH

All of human history, on one disc above the clouds.

**[Play it](https://draphael89.github.io/hearth/)**. It wants a computer with a real graphics card and a recent browser.

![The disc from above: a river of time winds out from a snow-capped volcano, past temples, cathedrals and towers, to an edge that is still being built](site/hero.jpg)

History here is a spiral. A river of time runs out from the first fire, at the foot of the volcano in the middle, past 79 real places, to a rim that is still being built. Everything is drawn by code in the browser: there are no models, no textures and no recordings in this repository, only the typeface.

The whole thing is one HTML file. It works from disk and asks nothing of the network.

- **Watch the film.** Five and a half minutes, one unbroken take, one melody, one day: night at the first fire, dawn with the first seed, noon over Rome, sunset over the mills, the dark of the wars, city lights, and sunrise over the part that is not finished.
- **Explore.** Fly anywhere, drag the year from the first fire to now, change the hour, pick any of the 79 places.
- **Everyone who ever lived.** 1.17 million points of light, one for every 100,000 people ever born. Give it a year of birth and it finds yours among them.

Keys in the film: space pauses, the arrows move five seconds, M is sound, Escape leaves the film where you are and lets you fly.

## Build

    npm install
    npm run build        # out/index.html, with the music inside it
    npm run dev          # rebuilds on every reload
    npm run deploy       # builds, and puts the page on the gh-pages branch
    node tools/shot.mjs hero --w 1920 --h 1080 --n 48
    node tools/film.mjs --from 0 --to 330 --step 10
    node tools/render.mjs --w 3840 --h 2160 --fps 30 --crf 19 --out out/hearth.mp4
    node tools/score.mjs # the music, from the notes in src/score

The tools drive Playwright's headless Chromium and need `ffmpeg`.

## How it is made

| Where | What |
| --- | --- |
| `src/world` | The spiral of time, the land and river (worked out once on the graphics card), sea, rim, falls, towns, night lights, and the lives |
| `src/render` | Sky, volumetric cloud, shadows, occlusion, temporal anti-aliasing, bloom and the film response. three.js is used only to talk to WebGL2 |
| `src/arch` | The building kit and its 36 materials |
| `src/wonders` | The 79 places, one function each, with the order in which each was raised |
| `src/life`, `src/nature`, `src/fx` | People, animals, ships, trains and aircraft; forests; fire, smoke, lanterns and the launch |
| `src/film` | The camera's path, the light for each minute, the words |
| `src/score` | The melody and every instrument, synthesised offline |
| `src/ui` | The title, the dial, the cards |

`DESIGN.md` says why it is shaped the way it is.

## What is true and what is not

The places, dates and order are real. Distances and sizes are not: places are moved next to each other, and some are enlarged or shrunk so that they can be read. Dates before writing are the usual estimates. Known liberties: the water towers on the Pont du Gard are invented, the gorge at Petra is far too wide, and the towns between the wonders are typical of their time and not copies of any one town.

The count of everyone ever born, 117 billion by 2022, is from the Population Reference Bureau (Toshiko Kaneda and Carl Haub): https://www.prb.org/articles/how-many-people-have-ever-lived-on-earth/
