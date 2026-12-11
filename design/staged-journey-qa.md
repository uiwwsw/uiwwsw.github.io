# Staged journey QA

The scroll used to move the camera at a constant rate from the Moon to the
Earth. It now plays as six acts, each with its own length of scrolling.

| Act | Screens | Camera | What changes |
| --- | --- | --- | --- |
| Lunar dawn | 2.3 | settles on the surface | the sun clears the horizon, the ground goes from earthshine to full light |
| Liftoff | 1.0 | climbs to the route | wordmark and headline hand over |
| Earthrise | 1.5 | almost still | the Earth goes from a thin crescent to daylight |
| Stations | up to 1.7 between + 2 each (desktop) | one even curve through the titles and the gaps | the station is named by its dates, then its stars light up one after another |
| Approach | 0.9 | closes on the planet | the last titles let go |
| Night and Seoul | 1.1 + 1.5 | holds, then moves in on Korea | the planet turns to night, city lights and the Seoul light come on |

Stations are consecutive groups of about thirteen articles (65 articles make
five). On narrow screens a station holds one title per band, and the camera
moves through it the same way.

## Checks

Headless Chrome on the production build, 1440x900 at 2x and 390x844.

- Full trip by scrolling, desktop: 60 fps, 0 of 1382 frames over 18 ms, no long frames.
- Touch flicks, phone size: 59.8 fps, 3 of 1016 frames over 18 ms, worst 33 ms.
- GPU time per frame at 2880x1800: 2.0 to 3.6 ms across logo, Moon, liftoff, stars and Earth.
- Phone on emulated 4G: 637 KB before the scene (was 964 KB), scene ready in 3.8 s (was 5.8 s). The saving is the 2048-wide day map served to narrow screens (137 KB instead of 473 KB).
- Skip button, slider, archive, article, about, Esc from the Earth close-up, Home and End behave as before; leaving the close-up returns to the last station.
- Reduced motion starts in daylight after the opening; without WebGL the reading fallback is unchanged.
- The three.js chunk was not reduced: deep imports produce the same bundle, the size is the renderer itself.

Not covered: real phones. The numbers above are from an emulated viewport on a desktop GPU.

## Native scroll, one curve

Earlier versions held a scroll gesture at gates, capped the camera speed and rested the camera on every group of titles. Together these made the scroll stop and start: at a steady 0.5 screens a second on a desktop the camera stood still 37% of the time, in 20 separate stops, and the page position was written back whenever a gate was hit. All of that is removed.

Apple's iPhone 17 and AirPods Pro pages pin sections with `position: sticky` inside tracks of 118 to 250 viewport heights and use scroll snapping only for horizontal galleries; there is no vertical snap or stop. They pace a section by making it longer. This site now does only that.

- The page position is read and never written while the visitor scrolls. Buttons and star navigation still move the page on purpose.
- The table above gives the lengths; the camera no longer rests on each group of titles. Through the stars it follows one monotone curve through every station's first and last band.
- At a steady 0.5 or 4 screens a second the camera never stops among the stars and its peak speed is 1.3 times the average (5.3 and 3.3 times before on a phone layout).
- The way out from the lit Earth is up to 3.2 screens so that it is no faster than the stations.
- The picture follows the page with one fixed spring (response 18, about 0.11 s behind) and has no speed limit.
- Station date captions stay up for at least 1.4 seconds once shown; they are cut short on arrival and on the way back to the Moon.
- The Moon-to-Earth slider is hidden until it has keyboard focus; the page scrollbar shows the position.
- Not tested on a real phone or trackpad.

## Leaving the Moon, and what passes on the way

- The ground now reaches past the horizon with the same vertex budget: the mesh keeps its spacing around the landing site and stretches outward. It bends as a small world would, and far basins and dark seas appear only from above. The landing site itself is unchanged.
- During the climb the gaze drops to the ground falling away, then lifts to the Earth. Once under way the Moon keeps sinking out of the bottom of the frame and is gone before the first stars.
- A layer of small lights slides back through a box around the camera as the journey advances, so they pass as fast as the page is scrolled and stop when it stops. None sits on the line of flight.
- The deep sky has red hydrogen knots along the band, a few plainly orange and blue stars, and one colour multiplier that takes it from cold in the Moon's sky to warm near the Earth.
- Checked in the production build at 1024 wide and at 375 wide. With the pane in view the flight held 16.4–17.1 ms a frame; the climb itself could not be timed because the pane was throttled in the background.

## A quiet lower edge, and titles that take their time

- The round controls under the scene are gone. The help button's enlarged hit area was positioned against the whole bar, so it sat on top of every control beside it and none of them could be pressed. Rather than repair it, the row was removed: the guide already shows by itself after a quiet moment, the hum was four sine tones nobody asked for, the system's reduced-motion setting covers the pause, and the logo already returns to the Moon and recenters the view.
- The travel slider stays for keyboards and assistive technology and still shows only on focus. The sector picker stays and appears only when another sector has articles.
- A title now arrives in two beats: the leader is drawn from the star to the title (0.7 s), then the words settle in (0.9 s, starting 0.3 s later). It leaves in 0.9 s instead of 0.45 s. The fade lives on the wrapper alone; the title used to fade as well, and the two multiplied into something much shorter than either.
- Titles revealed by pointing at a star keep their quick 0.12 s entrance.
