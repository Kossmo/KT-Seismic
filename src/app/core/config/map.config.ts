export const MAP_CONFIG = {
  tileUrl: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
  tileAttribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
  center: [20, 0] as [number, number],
  zoom: 3,
  minZoom: 2,
  maxZoom: 18,
} as const;

export const USGS_FEEDS = {
  day: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson',
  week: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_week.geojson',
  month: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_month.geojson',
} as const;

export type FeedType = keyof typeof USGS_FEEDS;

export const FEED_LABELS: Record<FeedType, string> = {
  day: '24h',
  week: '7j',
  month: '30j',
};
