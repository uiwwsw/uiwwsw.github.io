import { clamp } from './observatory.js';

export const READING_START = .14;
export const READING_END = .965;
// A gap this many band-steps wide separates one station from the next.
export const STATION_GAP = 3.2;
export const stationCount = (articles) =>
  Math.max(1, Math.min(6, Math.round(articles / 13), articles));

// Writing is flown past in stations: a handful of consecutive articles share
// a stretch of the route, their depth bands sit close together, and open space
// lies between one station and the next. Bands never straddle a station.
export function planStations(articles, capacity) {
  const total = Math.max(1, Math.floor(articles) || 1);
  const size = Math.max(1, Math.floor(capacity) || 1);
  const groups = stationCount(total);
  const stations = [];
  const bands = [];
  let cursor = 0;
  let units = 0;
  for (let index = 0; index < groups; index++) {
    const count = Math.floor(total / groups) + (index < total % groups ? 1 : 0);
    const first = bands.length;
    if (index) units += STATION_GAP;
    for (let offset = 0; offset < count; offset += size) {
      if (offset) units += 1;
      bands.push({ station: index, first: cursor + offset,
        count: Math.min(size, count - offset), units });
    }
    stations.push({ index, first, last: bands.length - 1,
      firstArticle: cursor, articles: count });
    cursor += count;
  }
  const span = READING_END - READING_START;
  const unit = units > 0 ? span / units : 0;
  for (const band of bands)
    band.center = units > 0 ? READING_START + band.units * unit : (READING_START + READING_END) / 2;
  bands.forEach((band, index) => {
    const before = index ? band.center - bands[index - 1].center : Infinity;
    const after = index < bands.length - 1 ? bands[index + 1].center - band.center : Infinity;
    // Inside a station neighbours hand over at the midpoint (with some
    // stickiness); across a gap the titles simply let go.
    const reach = unit * 1.25 || Infinity;
    band.before = Math.min(before, reach);
    // The last titles let go too, once the traveller heads for the planet.
    band.after = Math.min(after, reach);
  });
  for (const station of stations) {
    station.start = bands[station.first].center;
    station.end = bands[station.last].center;
    station.bands = station.last - station.first + 1;
  }
  return { articles: total, capacity: size, bands, stations, unit };
}
export const bandOfArticle = (plan, index) => {
  const station = plan.stations.findLast((item) => index >= item.firstArticle) || plan.stations[0];
  return Math.min(station.last, station.first + Math.floor((index - station.firstArticle) / plan.capacity));
};

export function articleDistance(plan, articles, id) {
  const index = articles.findIndex(article => article.id === id);
  return index < 0 ? null : plan.bands[bandOfArticle(plan, index)].center;
}

export function readingGrid(width,height,compact) {
  const labelWidth=compact?156:198, labelHeight=compact?72:82;
  const top=Math.min(130,Math.max(96,height*.2)), bottom=Math.min(210,height*.3);
  const cols=Math.max(1,Math.min(compact?1:2,Math.floor((width-40)/(labelWidth+64))));
  const rows=Math.max(1,Math.min(2,Math.floor((height-top-bottom)/(labelHeight+54))));
  return {cols,rows,capacity:cols*rows,labelWidth,labelHeight,top,bottom};
}

// Keep the current band a little past its midpoint, so small reversals do not
// flash neighbouring titles. Between stations there is no current band.
export function resolveBand(progress, plan, previous = null) {
  const { bands } = plan;
  const inside = (band, slack) =>
    progress >= band.center - band.before * slack && progress <= band.center + band.after * slack;
  if (previous !== null && previous >= 0 && previous < bands.length && inside(bands[previous], .68))
    return previous;
  let best = -1;
  let distance = Infinity;
  bands.forEach((band, index) => {
    const gap = Math.abs(progress - band.center);
    if (gap < distance && inside(band, .5)) {
      best = index;
      distance = gap;
    }
  });
  return best;
}

// Titles of a band come up one after another on the way in: the first as the
// band takes over, the last just before its resting point. Approached slowly
// they appear singly; flown at, they arrive almost together.
export function titleAppearsAt(plan, bandIndex, slot) {
  const band = plan.bands[bandIndex];
  if (!band) return 0;
  const lead = Math.min(band.before, plan.unit * 1.25 || 0) * 0.5;
  return band.center - lead * (1 - Math.min(slot, band.count - 1) / band.count);
}
