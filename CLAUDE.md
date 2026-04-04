# Seismic — Carte des séismes en temps réel

## Description
Site expérimental de l'écosystème Kossmo. Visualise les séismes mondiaux en temps réel sur une dark map interactive avec sonification audio. Chaque séisme déclenche des ripples canvas et un son dont le timbre, le pitch et la réverbération dépendent de la magnitude et de la profondeur.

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

## Dépendances
```bash
npm i leaflet tone
npm i -D @types/leaflet
```
`node_modules/leaflet/dist/leaflet.css` dans `styles[]` de `angular.json` (avant `src/styles.scss`).

## API
- Feed principal : `https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson`
- Alternatives : `all_week.geojson`, `significant_month.geojson`
- Query API (plage de dates) : `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&starttime=YYYY-MM-DD&endtime=YYYY-MM-DD&orderby=time-asc`
- Format : GeoJSON FeatureCollection
- Pas de clé API, pas de CORS issues, accès direct depuis le client

## Structure actuelle
```
src/app/
  core/
    models/earthquake.model.ts           → UsgsResponse, UsgsFeature, Earthquake
    config/map.config.ts                 → Tile URL, centre, endpoints USGS (day/week/month)
    services/
      earthquake.service.ts             → Fetch USGS + signals + auto-refresh 5min
      playback.service.ts               → Moteur rAF : currentTime, playing, speed, mode, activeWaves, recentEarthquakes
      wave-renderer.service.ts          → Canvas overlay (attaché au container, pas overlayPane), 5 anneaux décalés 120ms
      sonification.service.ts           → Tone.js lazy, Synth→Filter→Reverb, signals muted + memeMode + volume
      meme-audio.service.ts             → HTMLAudioElement pool pre-loadé depuis public/sounds/memes/
  features/
    map/
      map.component.ts/html/scss        → Carte Leaflet + canvas overlay, orchestrateur principal
  shared/
    components/
      playback-bar/                     → Transport Play/Pause/Live, scrubber, vitesse 1x/10x/100x, feed 24h/7j/30j
      event-log/                        → Mini-feed top-left, 8 derniers séismes déclenchés
      event-side-panel/                 → Slide-in droite (bottom sheet mobile), liste filtrée par magnitude
      info-panel/                       → Détails séisme, floating card desktop / bottom sheet mobile
    pipes/
      magnitude-label.pipe.ts          → "Minor", "Moderate", "Strong", "Major"
      relative-time.pipe.ts            → "3 minutes ago"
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

## Layout UI

| Zone | Élément |
|---|---|
| Haut-gauche | Attribution Leaflet → Event log (top: 76px) |
| Haut-droite | Badge EVT count (cliquable → ouvre EventSidePanel) |
| Bas-gauche | Contrôles audio : mute + volume slider + bouton MEME |
| Bas-droite | Zoom natif Leaflet supprimé (scroll/pinch uniquement) |
| Bas (flux normal) | Playback bar |

**Structure flex :** `.map-wrapper` (flex colonne 100dvh) → `.map-area` (flex:1, position:relative) → overlays en `position:absolute`. La playback bar est un enfant de flux normal sous `.map-area`.

## Carte Leaflet
- Initialiser dans `afterNextRender` (pas AfterViewInit)
- Tile : `https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png`
- `preferCanvas: true`, `zoomControl: false`, `attributionControl: false` (repositionné manuellement)
- Bounds : `[-85, -180] → [85, 180]`, `maxBoundsViscosity: 1.0`
- `effect()` sur `playbackService.activeWaves()` → `waveRenderer.updateWaves(waves)`
- `effect()` sur `playbackService.recentEarthquakes()` → sonification

## WaveRendererService
- Canvas attaché à `map.getContainer()` directement (**pas** `overlayPane` — les overlayPane reçoivent des CSS transforms pendant le pan qui décalent les ondes)
- `setTransform` au lieu de `scale` pour éviter l'accumulation DPR sur resize
- 5 anneaux concentriques par séisme, décalés de 120ms chacun
- Couleurs par magnitude : cyan `#00e5ff` (M<5), amber `#ffaa00` (M5-7), rouge `#ff3333` (M7+)

## PlaybackService
- Moteur requestAnimationFrame indépendant
- Modes : `live` (temps réel, refresh 5min) | `replay` (lecture accélérée des données chargées)
- Vitesses : 1x / 10x / 100x
- Signals exposés : `playing`, `mode`, `currentTime`, `speed`, `activeWaves`, `recentEarthquakes`
- `triggerNow(eq)` : déclenche wave + son immédiatement sans déplacer le curseur (utilisé par EventSidePanel au clic)
- `setDataset(earthquakes[])` : alimente le moteur avec les données USGS

## Sonification (Tone.js)
- **Init lazy** : `import('tone')` dynamique au premier clic utilisateur (autoplay policy)
- Overlay discret "Click anywhere to enable sound" au chargement
- Chaîne audio : `Synth → Filter → Reverb → Destination`

| Magnitude | Forme d'onde | Attaque | Filtre passe-bas |
|---|---|---|---|
| < 3 | `sine` | 10ms | ~4000 Hz |
| 3–5 | `sine` | 40ms | ~4000 Hz |
| 5–7 | `triangle` | 150ms | ≤ 800 Hz |
| ≥ 7 | `triangle` | 350ms | ≤ 800 Hz |

- Pitch : `freq = 800 / (mag + 1)` → ~73–800 Hz (inversé : gros séisme = note grave)
- Volume : `gain / 200`
- Réverb forcée ≥ 45% pour M5+
- Signals : `muted`, `volume`, `memeMode`

## Meme Mode
- Signal `memeMode` dans `SonificationService`, toggle via bouton MEME (style monospace, glow amber quand actif)
- `MemeAudioService` : pool de `HTMLAudioElement` pre-loadés au démarrage depuis `public/sounds/memes/`
- 21 fichiers MP3 (beep, bruh, air_horn, vine_boom, oh_no, holy_shit…)
- Clone depuis le pool pour éviter le blocage autoplay dans le RAF
- `EventSidePanelComponent` utilise aussi `memeMode()` au clic

## Ambiance visuelle
Dark terminal scientifique.
```scss
:root {
  --bg: #050a05;
  --text-primary: #f0f0f0;
  --text-secondary: #666;
  --accent-cyan: #00e5ff;
  --accent-amber: #ffaa00;
  --accent-danger: #ff3333;
  --font-mono: 'IBM Plex Mono', monospace;
  --font: 'Inter', system-ui, sans-serif;
}
```
IBM Plex Mono pour les données numériques, Inter pour les labels.

## Responsive
- La carte EST le layout (100dvh)
- Un seul breakpoint : `@media (max-width: 768px)`
- Mobile : EventSidePanel en bottom sheet slide-up, InfoPanel en bottom sheet
- Touch : Leaflet gère nativement pinch-to-zoom

## Routing
Route unique lazy-loaded :
```ts
{ path: '', loadComponent: () => import('./features/map/map.component').then(m => m.MapComponent) }
```

---

## Features planifiées

### Sound of the Day
Rejoue tous les séismes de la veille en ~60 secondes.

**Données :** USGS query API avec `starttime` / `endtime` de la veille (format `YYYY-MM-DD`).

**Service `sound-of-day.service.ts` :**
- `fetchYesterday()` → appel query API, retourne `Earthquake[]` triés par `time asc`
- Signal `state : 'idle' | 'loading' | 'playing' | 'done'`
- Moteur interne : `Tone.Transport` pour scheduler les notes dans le temps (`transport.schedule()`)
- Durée totale fixe 60s → calculer `timeScale = 86400000 / 60000` pour positionner chaque note
- Pas de canvas, pas de RAF : uniquement audio

**Composant `sound-of-day-player/` :**
- Bouton discret dans le layout (ex: zone bas-droite)
- Overlay minimal : date "Yesterday — N earthquakes", barre de progression, play/stop
- Design : style terminal, monospace, fond `rgba(0,0,0,0.85)`

---

### Heatmap
Visualisation de densité des séismes sur la période chargée.

**Dépendance :** `leaflet.heat` (npm i leaflet.heat)

**Dans `MapComponent` :**
- Signal `heatmapVisible = signal(false)`
- `effect()` sur `heatmapVisible` : crée ou détruit le `L.heatLayer`
- Données : `earthquakeService.earthquakes()` mappées en `[lat, lng, intensity]`
  - Intensité : `Math.min(eq.magnitude / 8, 1)` (normalisé 0–1)
- Options heatLayer : `{ radius: 25, blur: 15, maxZoom: 10, gradient: { 0.3: '#44cc66', 0.6: '#ffaa00', 1.0: '#ff3333' } }`
- Les markers/waves restent visibles par-dessus (heatmap en arrière-plan)

**Bouton toggle :**
- Icône "flamme" ou grille, dans la zone des contrôles audio (bas-gauche)
- État actif : glow cyan

---

### Dashboard Stats Overlay
Panneau de statistiques en temps réel.

**Composant `stats-overlay/` (shared/components) :**
- `position: fixed` en haut-droite, sous le badge EVT
- Computed signals depuis `earthquakeService.earthquakes()` :
  - `biggestToday` : `max(magnitude)` parmi séismes des 24h
  - `totalCount` : longueur du tableau
  - `mostActiveRegion` : group by dernière partie de `place` (après "of "), prendre le max count
  - `tsunamiActive` : nombre de séismes avec `tsunami: true`
- Pas de nouveau service — tout en `computed()` dans le composant
- Design : petits blocs monospace, valeurs en cyan/amber/rouge selon seuils
- Toggle show/hide via clic (signal `expanded`)
- Mobile : replié par défaut, icône seule visible

---

### Mode Follow (centre sur un séisme)
Centrer la carte sur un séisme depuis l'EventSidePanel.

**Dans `EventSidePanelComponent` :**
- Ajouter `output focusEarthquake = output<Earthquake>()`
- Bouton "locate" (icône viseur `⊕`) sur chaque ligne de la liste
- `onLocate(eq, event)` : `event.stopPropagation()`, émet `focusEarthquake`

**Dans `MapComponent` :**
- Handler `onFocusEarthquake(eq: Earthquake)` : `this.map!.flyTo([eq.lat, eq.lng], 7, { animate: true, duration: 1.2 })`
- Binding dans le template : `(focusEarthquake)="onFocusEarthquake($event)"`
- Le side panel reste ouvert — pas de fermeture automatique

**UX :** icône viseur monospace, hover glow cyan, pas de tooltip nécessaire (le contexte est clair).

---

## Déploiement
- Stage 1 : `node:22-alpine` → `npm ci` + `ng build --configuration=production`
- Stage 2 : `nginx:alpine` → copie `dist/seismic/browser` dans `/usr/share/nginx/html`
- Config nginx avec `try_files $uri $uri/ /index.html`
- Push sur `master` → déploiement automatique via Coolify
