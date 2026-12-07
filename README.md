# uiwwsw.github.io

Author-owned writing and images: [콘텐츠 이용 안내](CONTENT-RIGHTS.md). Existing code and third-party licenses remain unchanged.

A 3D writing portfolio: leave the Moon, approach Earth, and discover a real Velog article in every star. Built with React, Vite, Three.js, React Three Fiber, and drei.

## Exploring the universe

- **Same universe, a different night:** each new page visit or reload chooses a fresh local seed. More than 95% of decorative background stars change, along with dust flow and the single meteor's timing/direction. The 96 bright anchors in each first-HTML layout stay fixed for the existing seamless sky handoff. Article stars wander up to 3.2 world units around their saved coordinates, within their sector and with neighbor/Earth clearance checks; IDs, links, chronological order and the append-only registry do not change. Reading, filtering, sector changes and returning home retain that visit; browser history-back restores it when history state is available. No cookie, persistent storage, URL seed, tracking or in-flight shuffle is added. See [visit variation QA](design/visit-variation-qa.md).
- **The page really scrolls.** A fixed stage sits over a tall native scroll track, and the scene is a pure function of the scroll position: wordmark, lunar landing, liftoff, the flight between the stars, arrival at Earth. Scrolling down travels toward Earth and scrolling up returns, on every device, with the browser's own momentum, keyboard and assistive-technology behavior. The camera eases toward the scroll position with a critically damped spring sampled once per frame, so wheel notches, trackpads and touch flings all produce the same smooth path. Reduced motion follows the page exactly and skips the opening, and “별로 바로 가기” jumps past it.
- **The journey is staged, not linear.** The scroll position still decides everything, but the camera rests while the picture changes and hurries in between: the sun rises over the lunar ground, the Earth turns from a thin crescent to daylight after liftoff, articles are flown past in stations of about thirteen (named by when they were written) whose stars light up one after another on arrival, and the planet turns to night with its city lights at the end. Phones drift evenly through a station instead of stopping at every title.
- **Fast is a drift, slow is one title at a time.** A single wheel spin or swipe, however hard, is held only at the four big changes: the end of the sunrise, the lit Earth, the full Earth and the night. Among the stars the camera keeps moving, and the date of each new stretch of time stays on screen for at least 1.4 seconds however fast it is flown past. Those play out at no more than 2.6 screens a second. Scrolling that keeps pressing on one of them is not met with a frozen picture: the scene gives way by up to 0.3 screens over one second, then lets go and carries on to the next, so nobody has to stop and start again. Among the stars nothing is held: thrown hard, the camera picks up speed gradually, cruises at up to 5.5 screens a second along one flowing curve through the stations (the per-band rests melt away above about 1 screen a second) and coasts to a stop. Scrolled slowly it rests on each band, and that band's titles come up one after another on the way in. The track is 1.5 viewport heights per journey screen. The slider, buttons, star navigation, `Home` and `End` are not held, and reduced motion has no gates.
- A vertical touch belongs to the browser and scrolls the page. Horizontal swipes and mouse drags look around; the initial direction stays locked until the finger lifts. Two-finger pinch still travels. Star labels pass gestures through without accidentally opening an article. No wheel or touch event is intercepted or cancelled.
- Once the opening world settles, **4 seconds without action** reveals a small **조작 안내** cue; activity dismisses it and **14 seconds of renewed inactivity** brings it back. The help button opens it immediately. Reading, hidden tabs, loading/failures and the Earth close-up suppress it. Only three animation cycles run; pause/reduced motion stay static, and the cue never captures input or steals focus. See [discovery and idle QA](design/discovery-idle-qa.md).
- Pinch uses `0.18 × log(new span / previous span)`, sampled once per animation frame, and nudges the page scroll. The slider, buttons and star navigation move the same scroll position: short moves glide, long jumps dip briefly to black instead of racing through the sky. Reading panels and controls retain native page zoom. See [smooth flight QA](design/smooth-flight-qa.md).
- Tap the compass to center the view without resetting travel. Reading a star and returning preserves the previous viewing direction. A drag does not accidentally open an article; ordinary star taps and keyboard activation still work.
- Past the arrival at Earth, the last stretch of the scroll continues into a Korea-focused close-up where a small warm light brightens over Seoul and the GitHub / Velog destinations appear. Scrolling back up, “별들 사이로 돌아가기” or `Esc` leaves it. There is no hint, meter or timer; it is simply the end of the page. Non-WebGL visitors keep the complete reading archive.
- Select a star to read, or use “글 목록” to search all posts and filter by topic or code content.
- Photo-only posts are readable too. Images stay in their original order, fit the mobile reader without cropping, and link to their original size in a new tab. Only the first image loads eagerly; later images load as they approach the viewport. Each failed image has its own retry and Velog fallback.
- Actual article titles become available just past 12% of the ordinary route, rather than waiting until roughly 41% for topic-cloud labels to switch to individual writing. Nebulae remain decorative; every title now belongs to the real star at its connector dot. If several stars sit under one tap, choose from the nearby-story list. Subject filters and the complete archive remain available.
- “탐험 구역” represents spatial capacity, not a subject or year classification. New writing fills the Moon–Earth route up to 96 reserved star slots, then numbered “기록 성운” regions of the same capacity. All current 59 articles belong to the home route. Year/topic changes do not move a star; “연도·주제로 찾기” searches the full archive across every region, with 24 stories per page. See [sector allocation QA](design/sector-allocation-qa.md).
- Keyboard: `/` opens search, `←` / `→` look around, and `Esc` closes the current panel or leaves the Earth close-up. `↑` / `↓`, `PageUp` / `PageDown`, `Space`, `Home` and `End` scroll the page as they do everywhere else.
- The native bottom slider has a 44px-high input area and a 44×44px draggable thumb, a rail that fills with the scroll position, a keyboard focus outline and 0.1% steps.
- Reduced-motion preferences disable ambient animation and animated camera transitions. The pause control stops ambient motion and automatic travel.
- Even at rest, the universe moves: procedural nebula flow, independently shimmering stars, two-depth drifting dust, moving cloud shadows and a faint polar atmospheric shimmer. A brief distant light trail passes every 16–24 seconds, first appearing after 3.5–7.5 seconds according to the visit seed; trails never stack. These are artistic atmosphere effects, not a physical simulation or additional article stars. The Earth-focus mode fades the decorative sky out to keep Korea unobstructed.
- Atmospheric effects freeze while a panel is open or motion is paused/reduced. Hidden tabs stop both the ambient clock and canvas rendering; resuming does not fast-forward the scene. Decorative dust is one GPU point batch (480 particles on mobile / 960 on desktop), with one quarter in a smaller, faster near volume; the occasional trail adds one draw only while visible. Existing article coordinates and picking targets do not move with these effects. See [Earth focus and idle-motion QA](design/earth-focus-qa.md) for the current checks and live-verification limitation.
- The immersive reader retains the `?article=<slug>` address; old numeric article links also resolve. Search filters are shareable in the URL. Each article also has a permanent `/writing/<slug>/` reading page for search engines and sharing, with a link back to its star.
- The typeface is split by how often characters are needed: a 160 KB file with Latin, symbols and the Hangul of the interface, titles and summaries is preloaded; article-body characters, everyday Hangul and the full font follow only when a page shows them. After adding a lot of new writing, `python3 scripts/subset-font.py` (needs `fonttools` and `brotli`) moves the new characters into the small files; nothing breaks if it is not run.
- If WebGL or an asset fails, the full searchable reading archive remains available.

## Scene and content

`src/utils/observatory.js` builds metadata from the checked-in Velog archive. Categories are inferred from titles and code content. `src/data/sky-registry.json` stores star coordinates, numeric link aliases, and sectors. V2 repairs the old initial-batch split once: the original 58 home stars remain unchanged and the stranded 59th article moves home, retaining its ID and numeric alias. Thereafter the registry is append-only: new, reordered, edited or removed posts do not change existing saved coordinates or reuse old links. Deleted posts retain reserved slots so their eventual return does not move other stars. Visit-specific offsets are applied only at runtime. New posts use the first region with capacity, regardless of year/topic, and create a new numbered region only when all reserved slots are full.

`UniverseScene.jsx` handles travel and the procedural background; `CelestialBodies.jsx` renders Earth's day/night/cloud/atmosphere shaders and the lunar terrain. `ArticleSky.jsx` draws the active sector in one `THREE.Points` batch, plus at most four decorative topic nebula sprites. Picking uses the current camera every frame and a capped candidate list (36 mobile / 64 desktop), with the same near/edge visibility rule as the shader and real line-of-sight Earth occlusion. Bodies update before the camera, which updates before labels/picking. Layout is checked five times a second against measured UI bounds; titles try either side and upper/lower corners of their fixed star anchor. At most 3 / 5 labels are shown, with stable priority and 0.45-second retirement. A separate delta-based UI clock cannot be stranded when Fiber resets its absolute clock after hiding/resuming the tab. Title budgets are not star deletion: visible points without titles remain selectable. Saved coordinates, visit seeds and canonical links do not change.

Earth uses one opaque geographic surface, one thin cloud-only shell and one atmospheric rim. All share the Korea-centered geographic frame and bounded sway. The cloud shell samples only the packed texture's blue channel, has at most 36% opacity, moves about 1.7° per active minute and casts a faint 6% shadow; it does not repaint moving white regions into the terrain color. The additional cloud draw reuses existing textures. See [Earth-layer QA](design/earth-layers-qa.md).

Runtime optimization keeps the same visual quality: star projection is skipped before exploration, while reading an article and during Earth-only focus. Interactive frames reuse private per-sector projection records and candidate arrays; React labels and click results receive independent snapshots. Label-only Earth bounds run at 5 Hz, while hit coordinates still follow every interactive frame. Memoized Earth, nebula, background-star and dust components skip unchanged-prop React work during travel; their existing `useFrame` animation continues. Textures, particle counts, draw batches, lazy loading and saved star positions are unchanged. See [runtime optimization QA](design/runtime-optimization-qa.md); run `node scripts/benchmark-star-projection.js` for the isolated CPU comparison.

`npm run prepare-content` generates a metadata-only `src/data/velog-index.json` and content-addressed `public/data/articles/*.json` bodies. Dev, test and build run it automatically. Generated files are ignored; source content and the stable registry are tracked. The reader fetches a body only when selected, cancels stale requests, offers retry on failure, and retains at most 12 bodies in memory. New or uncached bodies require a network connection; an external Velog link remains available on errors.

The scraper's `scripts/lib/article-content.js` uses Marked and Cheerio at build time to extract ordered text, code and image blocks. It does not truncate reading paragraphs, remove image-only posts, or publish raw HTML. Image blocks retain HTTPS `src` and `alt`; no credential-bearing or executable URLs are accepted. `contentVersion` invalidates older lossy extraction caches before using conditional HTTP requests. An archive containing only photos is valid; the legacy word-cloud file may then be empty. See [photo-post QA](design/photo-posts-qa.md).

Planet texture sources and attribution are documented in `public/textures/README.md` and the site's About panel. Shading references the [Three.js Earth example](https://threejs.org/examples/webgpu_tsl_earth.html), implemented in GLSL for the existing WebGL stack. No game assets are used. Distances and star positions are artistic rather than astronomical.

The landscape social thumbnail is `public/og-yoon-changwon-v2.png`, with crisp English and Korean name typography. Metadata uses an absolute, versioned image URL plus its actual dimensions and accessible alternative text. The image-edit prompt and provenance are recorded in `design/og-thumbnail.md`.

The favicon is an original code-native crescent and star: `public/favicon-moon-v3.svg`. Matching 16/32 px PNG, multi-size ICO and 180 px Apple touch assets are checked in. To regenerate them, run `scripts/generate-favicons.cjs` with `sharp` available locally (or via `NODE_PATH`); this optional design tool is not a build dependency. Versioned icon URLs replace the old full-size image preload.

## Local development

```bash
npm install
npm run dev
```

Vite will start on the port shown in the terminal (default: http://localhost:5173).

## Production build

```bash
npm test
npm run build
```

Builds the app only, using the checked-in data files already in `src/data`.

The build also generates complete static reading pages and runs `npm run check:seo` before deployment. Use `npm run preview` to check these production-only pages locally; the Vite development server is for the interactive universe.

To refresh Velog content before building:

```bash
npm run refresh-content
npm run build:app
```

Or run the full refresh + build pipeline:

```bash
npm run build:full
npm run preview
```

`npm run preview` serves the production build locally for a final check.

## Deployment

GitHub Pages deployment is automated through `.github/workflows/deploy.yml`:

- Every push to `main` (or a manual workflow dispatch) installs dependencies, runs `npm run build`, and uploads the generated `dist` folder as a Pages artifact.
- The artifact is published to the GitHub Pages environment so the site stays in sync with the latest code without committing build outputs manually.
- Because CI rebuilds and deploys automatically, the generated `dist` directory is ignored in Git and does not need to be checked in.

Weekly content refresh is handled separately by `.github/workflows/monthly-update.yml`:

- Every Monday at 9:17 AM KST, the workflow refreshes Velog data, builds the site, commits refreshed JSON only when content changed, and deploys the updated Pages artifact in the same run.
- Running refresh and deployment in one workflow avoids a stale-data race between scheduled content updates and the Pages deploy job.
- Pagination continues to an empty page, without the old 1,000-post cutoff. Invalid responses, repeated/cyclic cursors and failed extraction abort before replacing archive content. Unchanged posts reuse parsed content; HTTP validators avoid downloading unchanged bodies when Velog supplies and honors them, with a source hash as the fallback. This still checks all post URLs—there is no assumed reliable update timestamp.
- The refresh commits `sky-registry.json` together with the archive and runs the same tests before deploying.
- The workflow filename stays `monthly-update.yml` to preserve its existing dispatch/API URL, but its schedule is weekly. No content changes means no build, commit or deploy on scheduled runs.
- The `uiwwsw/uiwwsw` profile follows at 09:47 KST every Monday. It checks this workflow's current-week completion through the public GitHub API before reading the published archive, waiting up to 30 minutes for a delayed run. A failed/missing refresh blocks the scheduled profile update rather than treating old content as fresh. GitHub schedules can be delayed or dropped; these times are targets, not delivery guarantees.
- For an urgent new article, manually run **Weekly Data Update**, wait for its successful completion (including Pages deployment), then run **Update Profile Content** in `uiwwsw/uiwwsw`. There is no cross-repository dispatch secret; manual source runs do not automatically trigger the profile. Both repos retain their last published content on fetch failures.
- Weekly refresh balances freshness (normally within a week) against checking every Velog article. The profile's pins and product feed update weekly too; its manual trigger remains available between runs.

## Search visibility

`scripts/build-seo.js` runs after Vite on every build, including the weekly refresh. It generates:

- A homepage title/description identifying **윤창원 / Yoon Changwon / uiwwsw**, a frontend developer who writes. Matching visible profile copy and `Person`, `ProfilePage`, and `WebSite` structured data connect the author to the existing GitHub and Velog profiles.
- `/writing/<slug>/index.html` for every real article: the full ordered text, code and photographs are present in the HTTP response, without requiring JavaScript or WebGL. Each page includes a unique title/description, self-canonical, article social metadata, `BlogPosting` and breadcrumbs. Photo posts use their first real image; text-only posts use the portfolio thumbnail. Publication dates come from Velog; modification dates are deliberately omitted because the source does not currently provide a reliable one.
- `/writing/` and `/writing/page/<n>/` with at most 24 posts per page and crawlable pagination. The universe's article links now have real `href` destinations; normal clicks still open the immersive reader, while modified clicks and “글 전용 페이지” open the static page.
- `/sitemap.xml` containing the homepage, every archive page and every article, plus `/robots.txt` declaring the sitemap. Only preferred static URLs are listed, not search filters or alternate `?article=` views. The immersive view updates its canonical/metadata to the corresponding static page and restores the homepage metadata when closed.
- Visible homepage fallback content and recent article links when JavaScript does not run, and content-hashed reader CSS to avoid stale service-worker styles.

`npm run check:seo` verifies the final built HTML, all local links/assets, canonical metadata, structured data, sitemap coverage, and exact text/code/image block preservation. Generated pages remain in ignored `dist`; no manual page maintenance is needed when new writing arrives. Static paths reuse the Velog slug (independent of title, date and numeric IDs). Unsafe or filesystem-oversized slugs fail the build rather than silently omitting an article.

## Stable startup

The homepage is prerendered from the real `App` through `entry-server.jsx`, then hydrated in place. Its header, hero, article count, featured link and flight controls already have their final responsive layout before JavaScript runs. Only a small count/featured-title snapshot is embedded; the complete metadata catalog and article bodies stay lazy-loaded as the archive grows. An early featured-link click can use its static article URL before the catalog is ready.

The separate reading-layout fallback is restricted to `<noscript>` so it cannot flash before the universe. Its CSS is loaded only for no-JS reading; every individual SEO article page remains complete HTML. Browser media/URL state is restored after matching hydration, and URL rewriting waits for restoration. The local font uses `font-display: optional` with preload to avoid a delayed swap.

Refresh starts with an inline decorative star/nebula backdrop in the real prerendered App, not an empty canvas or a different page. Only Earth's day map and the Moon map gate the base scene (711 KB combined, versus 2,487 KB for all four maps). They are discovered from HTML; low-priority scene/Three modulepreloads start the lazy runtime fetch early. Shared JSX/CJS helpers live in the React vendor chunk, so the initial UI no longer statically depends on the 3D bundle. After async shader preparation and two complete frames, the canvas crossfades over the backdrop for 1.4 seconds; the backdrop is then removed. Clouds/night lights load afterward in their own nonfatal boundary and blend into the same Earth. Reduced motion skips transitions. Service-worker cache writes run in the background instead of delaying response streams, while existing offline fallback remains. See [progressive startup QA](design/progressive-startup-qa.md) for build checks and live-verification limits.

### One-time owner setup

1. In [Google Search Console](https://search.google.com/search-console), add the URL-prefix property `https://uiwwsw.github.io/` and verify ownership. In [Naver Search Advisor](https://searchadvisor.naver.com/), add and verify the same site. Preserve any verification file/meta tag supplied by those services; no token or registration is fabricated by the build.
2. Submit `https://uiwwsw.github.io/sitemap.xml` to both services. You only need to submit the sitemap once; the weekly workflow keeps its contents current.
3. Inspect the homepage and a `/writing/<slug>/` page in Search Console, then request indexing if needed. Check Naver's collection/indexing status separately. Account registration and sitemap submission require the owner's authenticated access and are not performed by the GitHub workflow.

SEO makes pages discoverable; it cannot promise indexing or a rank for broad searches such as “개발자”. Because the original articles also appear on Velog, a search engine may choose the Velog original as its canonical even though the portfolio declares its own preferred URL. Original-source links remain visible, and Velog content/settings are not modified. See [the SEO QA record](design/seo-qa.md).

References: [Google's JavaScript SEO guidance](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics), [crawlable links](https://developers.google.com/search/docs/crawling-indexing/links-crawlable), [Article structured data](https://developers.google.com/search/docs/appearance/structured-data/article), [canonical URLs](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls), and [Naver's SEO guide](https://searchadvisor.naver.com/guide/seo-basic-intro).

## Scaling verification

`npm test` covers content integrity, stable links/positions, 300/1,000/3,000-post sectors, selection bounds, loader retry/cache/cancellation, pagination safety, touch input, Korea orientation and the secret signal.

In development only, `?stress=300`, `?stress=1000`, and `?stress=3000` add clearly marked synthetic writing and a rendering counter. Combine with `&webgl=off` or `&motion=reduce` for fallback checks. These switches and synthetic articles are excluded from production builds. See [the QA record](design/scaling-qa.md) for observations and limits. If the metadata catalog itself becomes too large, the next step is year-sharded indexes; batching the scene does not eliminate metadata download costs.

`?ambient=1` shows the real sky's FPS/draw counts and ambient clock in development (without synthetic posts). Use it to verify idle motion, pause/resume and `&motion=reduce`; it is not displayed in production. See [ambient QA](design/ambient-qa.md).
