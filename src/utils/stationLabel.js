const month = (value) => {
  const match = /^(\d{4})-(\d{2})/.exec(value || "");
  return match ? { year: Number(match[1]), month: Number(match[2]) } : null;
};

// Names a station by when its articles were written. Articles arrive newest
// first, so the range is read from the last one back to the first.
export function stationLabel(articles, station) {
  if (!station || !articles?.length) return null;
  const group = articles.slice(station.firstArticle, station.firstArticle + station.articles);
  const dates = group.map((article) => month(article.publishedAt)).filter(Boolean);
  if (!dates.length) return null;
  const order = (date) => date.year * 12 + date.month;
  const from = dates.reduce((a, b) => (order(b) < order(a) ? b : a));
  const to = dates.reduce((a, b) => (order(b) > order(a) ? b : a));
  let when = `${from.year}년 ${from.month}월`;
  if (order(from) !== order(to))
    when += from.year === to.year
      ? `부터 ${to.month}월까지`
      : `부터 ${to.year}년 ${to.month}월까지`;
  return { when, count: `글 ${group.length}편` };
}
