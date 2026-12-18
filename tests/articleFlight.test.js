import test from 'node:test';
import assert from 'node:assert/strict';
import { corridorStars } from '../src/utils/flightCorridor.js';
import { planStations, readingGrid, articleDistance } from '../src/utils/depthBands.js';

test('article links match real corridor on desktop and mobile viewports', () => {
  const articles = Array.from({ length: 50 }, (_, i) => ({
    id: `article-${i}`,
    topic: i % 4 === 0 ? 'engineering' : i % 4 === 1 ? 'essay' : i % 4 === 2 ? 'project' : 'retrospective',
    color: '#c0bee4',
    publishedAt: '2026-01-01',
    title: `글 ${i}`,
    summary: '요약',
    sectorId: 'home',
  }));
  const sector = { id: 'home', origin: [0, 0, 0], articles, label: '홈' };

  const viewports = [
    { width: 1440, height: 900, compact: false },
    { width: 390, height: 844, compact: true },
  ];

  for (const viewport of viewports) {
    const route = corridorStars(articles, sector, viewport.compact, 0, viewport);
    const grid = readingGrid(viewport.width, viewport.height, viewport.compact);
    const plan = planStations(route.length, grid.capacity);

    for (const star of route) {
      assert.equal(articleDistance(plan, articles, star.id), star.readAt);
    }
    assert.equal(articleDistance(plan, articles, 'unknown'), null);
  }
});
