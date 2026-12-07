# Staged journey QA

The scroll used to move the camera at a constant rate from the Moon to the
Earth. It now plays as six acts in which the camera rests while something in
the picture changes, then moves on quickly.

| Act | Screens | Camera | What changes |
| --- | --- | --- | --- |
| Lunar dawn | 2.3 | settles on the surface | the sun clears the horizon, the ground goes from earthshine to full light |
| Liftoff | 1.0 | climbs to the route | wordmark and headline hand over |
| Earthrise | 1.5 | almost still | the Earth goes from a thin crescent to daylight |
| Stations | 0.85 hop + 2 each (desktop) | fast across the gap, resting on each group of titles | the station is named by its dates, then its stars light up one after another |
| Approach | 0.9 | closes on the planet | the last titles let go |
| Night and Seoul | 1.1 + 1.5 | holds, then moves in on Korea | the planet turns to night, city lights and the Seoul light come on |

Stations are consecutive groups of about thirteen articles (65 articles make
five). On narrow screens a station holds one title per band, so the camera
drifts evenly through it instead of stopping at each.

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

## Gates and pace

Apple's iPhone 17 and AirPods Pro pages were checked for how they pace a hard scroll. Their stylesheets pin sections with `position: sticky` inside tracks of 118 to 250 viewport heights and use scroll snapping only for horizontal galleries; there is no vertical snap or stop. They slow a section down by making it longer. This site does that too (1.5 viewport heights per journey screen) and adds its own stop per gesture, which those pages do not have.

- Desktop 1440x900, 50 wheel events of 260 px per throw: 22 throws in a row stopped on 22 consecutive gates, none skipped. Throwing back stops on the previous gate.
- Three single 100 px notches move 0.22 journey screens (0.33 before).
- `End` reaches the last screen, `Home` the first, and the slider lands where it points.
- Phone size 390x844, one touch swipe with fling per throw: every stop was on or before the next gate, none skipped. Emulated flings are short; momentum on a real phone was not tested.

## Drift

The per-band and per-station gates made hard scrolling stop and start. They were removed; only the sunrise, the lit Earth, the full Earth and the night still hold a gesture.

- Desktop 1440x900, one throw of 160 wheel events from the lit Earth to the planet: the camera speed stays between 0.15 and 0.30 of the route per second for the whole cruise with no stop on the way, then eases out over about a second.
- Scrolled at 5 px per 20 ms into a station, the visible titles go 1, 2, 3, 4.
- The open stretch before a station is now up to 1.7 screens (0.85 before) so that flying through it is about as fast as flying through the station.
- Not tested on a real phone or trackpad.
- Each station after the first has a gate at the start of its open stretch, so the date caption of every stretch of time gets the pause the first one has. The count follows the number of stations.
- The Moon-to-Earth slider is hidden until it has keyboard focus; the page scrollbar shows the position.
- A gate that is pressed on gives way by up to 0.3 screens over its second, so the scene keeps moving slowly before it lets go.
- Wheel turned without a pause from the top (1440x900): held about a second at each of the four gates (2.30, 4.80, 23.70, 24.80 screens), then carried on; the whole trip took 12.6 s.
