# Seismic — Carte des séismes en temps réel

## Description
Site expérimental de l'écosystème Kossmo. Visualise les séismes mondiaux en temps réel sur une dark map interactive avec sonification audio. Chaque séisme est un cercle pulsant dont la taille, la couleur et le son dépendent de sa magnitude et profondeur.

## URL
- Production : https://seismic.kossmo.tech
- Coolify : https://coolify.kossmo.tech (projet : seismic)

## Commandes
- `npm start` → http://localhost:4200
- `npm run build` → dist/seismic/browser
- `npm test` → tests unitaires
- `npm run lint` → vérification du code

## Stack
- Angular (dernière version stable), standalone components, signals, OnPush, inject()
- SCSS
- TypeScript strict
- Leaflet (carte) + CartoDB Dark Matter tiles (gratuit, sans clé)
- Tone.js (sonification audio)
- USGS Earthquake API (gratuit, sans clé, sans backend)

## Dépendances à installer
```bash
npm i leaflet tone
npm i -D @types/leaflet
```
Importer `node_modules/leaflet/dist/leaflet.css` dans le tableau `styles` de `angular.json` (avant `src/styles.scss`).

## API
- Endpoint principal : `https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson`
- Alternatives : `all_week.geojson`, `significant_month.geojson`
- Format : GeoJSON FeatureCollection
- Pas de clé API, pas de CORS issues, accès direct depuis le client

## Structure
```
src/app/
  core/
    models/earthquake.model.ts        → UsgsResponse, UsgsFeature, Earthquake
    services/
      earthquake.service.ts           → Fetch USGS, signals, auto-refresh 5min
      sonification.service.ts         → Tone.js, mapping séisme → son
    config/map.config.ts              → Tile URL, centre par défaut, zoom
  features/
    map/
      map.component.ts/html/scss      → Carte Leaflet fullscreen, markers, animations
  shared/
    components/
      timeline/                       → Barre temporelle en bas, filtre par période
      info-panel/                     → Overlay détails du séisme cliqué
    pipes/
      magnitude-label.pipe.ts         → "Minor", "Moderate", "Major"...
      relative-time.pipe.ts           → "3 minutes ago"
```

## Modèles de données

### UsgsFeature (réponse API brute)
```ts
interface UsgsFeature {
  id: string;
  properties: {
    mag: number | null;
    place: string | null;
    time: number;           // epoch ms
    title: string;
    tsunami: number;
    sig: number;            // significance 0-1000
  };
  geometry: {
    coordinates: [number, number, number]; // [lng, lat, depth_km]
  };
}
```

### Earthquake (modèle interne normalisé)
```ts
interface Earthquake {
  id: string;
  magnitude: number;
  place: string;
  time: Date;
  lat: number;
  lng: number;
  depth: number;       // km
  significance: number;
  tsunami: boolean;
  title: string;
}
```

## Carte Leaflet
- Initialiser dans `afterNextRender` (pas AfterViewInit)
- Tile : `https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png`
- Activer `preferCanvas: true` pour la performance
- Fullscreen : `width: 100vw; height: 100dvh`
- `effect()` qui observe `earthquakeService.earthquakes()` et met à jour les markers
- Stocker les markers dans un `Map<string, L.Layer>` pour le diff

## Markers et animations
- Utiliser `L.divIcon` avec du HTML/CSS custom pour chaque séisme
- Cercles concentriques pulsants via `@keyframes` :
  - `scale(1) opacity(0.7)` → `scale(3) opacity(0)`
  - Taille proportionnelle à la magnitude : `Math.pow(2, mag) * 0.8` px, clamp 3-40
  - Durée inversement proportionnelle : gros séismes pulsent plus lentement
- Couleurs par magnitude : vert (<3) → jaune (3-5) → orange (5-7) → rouge (7+)
- GPU-optimisé : uniquement `transform` + `opacity`, `will-change`
- Pour le feed weekly (1000+ séismes) : `divIcon` animé seulement pour les plus significatifs, `L.circleMarker` canvas pour le reste

## Sonification (Tone.js)
- **Init lazy** : `import('tone')` dynamique au premier clic utilisateur (autoplay policy)
- Afficher un overlay discret "Click anywhere to enable sound" au chargement
- Chaîne audio : `Synth → Filter → Reverb → Destination`
- Mapping :
  - Magnitude → pitch (inversé) : `freq = 800 / (mag + 1)` → ~73-800Hz
  - Magnitude → durée : `mag * 0.4s`
  - Magnitude → volume : -20dB (faible) → 0dB (fort)
  - Profondeur → reverb wet : `depth / 700` (shallow = sec, deep = caverneux)
  - Profondeur → filtre passe-bas : shallow = 5000Hz (brillant), deep = 300Hz (étouffé)
- Synth type : `sine` pour mag < 5, `sawtooth` pour mag ≥ 5
- Signal `muted` pour toggle son

## Timeline
- `position: fixed; bottom: 0`, barre horizontale
- Représente 24h (feed day) ou 7j (feed week)
- Ticks colorés par magnitude (canvas pour la perf)
- Fenêtre draggable pour filtrer les séismes visibles sur la carte
- Output : `timeRange: { start: Date; end: Date }`

## Info Panel
- Apparaît au clic sur un marker
- Affiche : magnitude, lieu, profondeur, heure relative, badge tsunami si applicable
- Mobile : bottom sheet slide-up
- Desktop : floating card près du marker

## Responsive
- La carte EST le layout (100dvh)
- Un seul breakpoint : `@media (max-width: 768px)`
- Timeline : 32px mobile (ticks seuls) / 56px desktop (avec labels)
- Touch : Leaflet gère nativement pinch-to-zoom

## Styles globaux
```scss
:root {
  --bg: #0a0a0a;
  --text-primary: #f0f0f0;
  --text-secondary: #666;
  --accent: #ff5032;
  --accent-low: #44cc66;
  --accent-mid: #ffaa00;
  --accent-high: #ff2200;
  --font: 'Inter', system-ui, sans-serif;
}
body {
  background: var(--bg);
  color: var(--text-primary);
  font-family: var(--font);
  overflow: hidden;
}
```
Font Inter via Google Fonts.

## Routing
Route unique lazy-loaded :
```ts
{ path: '', loadComponent: () => import('./features/map/map.component').then(m => m.MapComponent) }
```

## Déploiement
Dockerfile identique au dashboard :
- Stage 1 : `node:22-alpine` → `npm ci` + `ng build --configuration=production`
- Stage 2 : `nginx:alpine` → copie `dist/seismic/browser` dans `/usr/share/nginx/html`
- Config nginx avec `try_files $uri $uri/ /index.html`

## Ordre d'implémentation recommandé
1. Scaffold Angular + dépendances + config (tsconfig strict, leaflet CSS)
2. Modèles + EarthquakeService (fetch + signals)
3. MapComponent avec Leaflet dark map + circle markers basiques
4. Wiring service → map via effect()
5. Animations CSS pulsantes (divIcon)
6. SonificationService (Tone.js lazy + mapping)
7. Interaction click : son + info-panel
8. Timeline avec filtre temporel
9. Responsive polish
10. Dockerfile + favicon
