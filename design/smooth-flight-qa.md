# Smooth flight: native scroll and a lighter scene — 2026-12-03

## What was wrong

The journey ran on a virtual scroll. The page itself could not scroll; wheel
events were cancelled and converted into impulses, the direction was inverted
(wheel up moved forward), and touch had no momentum because the browser never
scrolled anything. Position and opening progress went through React state on
every frame. The scene paid for a full-screen procedural nebula each frame and
for physically based lunar terrain, and the pixel ratio was capped at 1.25 on
phones to afford it, which made the picture soft.

## What changed

- The document scrolls natively. A fixed stage sits over a tall track whose
  height is the length of the journey in screens. `journeyTimeline.js` maps the
  scroll position to opening, flight, arrival and the Earth close-up, and back.
- The camera follows the scroll position through a critically damped spring,
  stepped once per frame inside the render loop. React hears only about a few
  discrete facts (opening finished, exploring, arrived); scroll-linked DOM is
  written as CSS variables.
- Buttons, the slider and star navigation move the same scroll position. Long
  jumps cut through black instead of racing through the sky.
- The nebula is rendered once into a texture. The lunar ground is one custom
  shader with a generated detail map, with no image download. Optional Earth
  night and cloud maps are decoded off the main thread and uploaded only while
  the traveller is standing still.
- Pixel ratio goes up to 2 on every device. Idle frames render at 30 fps.
- No `backdrop-filter`. The interface is type on black with one accent color.

## Measurements

Headless Chrome on an Apple M4, production build, same harness before and
after. These are not physical-phone measurements.

| | Before | After |
| --- | --- | --- |
| 130 wheel notches | reached 47% of the route | the whole route |
| Camera speed ripple, wheel | 0.97 | 0.29 |
| Camera speed ripple, trackpad swipes | 1.52 | 1.05 |
| Frames over 18 ms during a full wheel trip | not recorded | 0 of 1061 |
| GPU time per frame, desktop | 4.6–6.4 ms at 2304×1440 | 1.5–3.3 ms at 2880×1800 |
| Phone canvas | 487×1055 | 780×1688 |
| Bytes before the scene, emulated 4G | 1559 KB | 1308 KB |
| Scene ready, emulated 4G | 8.1 s | 6.8 s |

Ripple is the standard deviation of camera speed divided by its mean while
input is steady; the trackpad figure includes the pauses between swipes.

Touch momentum is the browser's own and cannot be reproduced by synthetic
touch events, so it has no number here.

## Checked by hand in the harness

- Desktop 1440×900 and phone 390×844: opening, hero, flight with labels,
  arrival, Earth close-up, archive, article and about panels.
- Opening a panel locks the page scroll and closing it returns to the same
  position. The slider, `Esc` from the close-up, `Home` and `End` work.
- Reduced motion: no opening, the scene follows the page exactly.
- WebGL disabled: the hero, the notice and the archive link remain; the flight
  controls and the scroll track are removed.

## Not done

- Font subsetting was done afterwards: the first screen now preloads a
  160 KB file instead of 523 KB (see `scripts/subset-font.py`). On emulated 4G
  that brought bytes before the scene to 964 KB and scene ready to 5.8 s.
- No physical-device frame-rate measurement.
