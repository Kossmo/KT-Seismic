import { Injectable, OnDestroy } from '@angular/core';
import type * as L from 'leaflet';
import { ActiveWave } from './playback.service';

const RING_COUNT = 5;
const RING_DELAY_MS = 120;

@Injectable({ providedIn: 'root' })
export class WaveRendererService implements OnDestroy {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private map: L.Map | null = null;
  private rafId: number | null = null;
  private waves: ActiveWave[] = [];
  private mapListeners: Array<() => void> = [];

  init(map: L.Map): void {
    this.map = map;

    this.canvas = document.createElement('canvas');
    this.canvas.style.cssText = `
      position: absolute;
      top: 0; left: 0;
      pointer-events: none;
      z-index: 450;
    `;

    // Attach directly to the map container — NOT to a pane.
    // Leaflet applies CSS transforms to panes during pan/zoom for smooth
    // animation. A canvas in a pane would be translated by that transform,
    // while latLngToContainerPoint() returns coordinates relative to the
    // container (ignoring the pane transform) → permanent parallax offset.
    map.getContainer().appendChild(this.canvas);

    this.ctx = this.canvas.getContext('2d');
    this.resize();

    const onResize = () => this.resize();
    map.on('resize', onResize);
    this.mapListeners = [() => map.off('resize', onResize)];

    this.startRenderLoop();
  }

  updateWaves(waves: ActiveWave[]): void {
    this.waves = waves;
  }

  private resize(): void {
    if (!this.canvas || !this.map) return;
    const container = this.map.getContainer();
    const dpr = window.devicePixelRatio || 1;
    const w = container.clientWidth;
    const h = container.clientHeight;

    this.canvas.width = w * dpr;
    this.canvas.height = h * dpr;
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;

    this.ctx = this.canvas.getContext('2d');
    if (this.ctx) {
      // setTransform resets any previous scale before applying — prevents
      // the dpr scale from accumulating across multiple resize() calls.
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  private startRenderLoop(): void {
    const tick = () => {
      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private render(): void {
    const ctx = this.ctx;
    const canvas = this.canvas;
    const map = this.map;
    if (!ctx || !canvas || !map) return;

    const dpr = window.devicePixelRatio || 1;
    const w = canvas.width / dpr;
    const h = canvas.height / dpr;

    ctx.clearRect(0, 0, w, h);

    const now = performance.now();

    for (const wave of this.waves) {
      const elapsed = now - wave.startedAt;
      if (elapsed < 0) continue;

      let point: { x: number; y: number };
      try {
        // latLngToContainerPoint returns pixels relative to the map container
        // top-left — matches the canvas position exactly since it's a direct
        // child of the container.
        point = map.latLngToContainerPoint([wave.lat, wave.lng]);
      } catch {
        continue;
      }

      const maxRadius = Math.min(120, Math.max(20, wave.magnitude * 15));

      for (let i = 0; i < RING_COUNT; i++) {
        const ringElapsed = elapsed - i * RING_DELAY_MS;
        if (ringElapsed < 0) continue;

        const progress = ringElapsed / wave.duration;
        if (progress >= 1) continue;

        const eased = 1 - Math.pow(1 - progress, 2);
        const radius = eased * maxRadius;
        const opacity = (1 - progress) * 0.75;
        const lineWidth = Math.max(0.5, (1.5 - i * 0.2) * (wave.magnitude / 5));

        ctx.beginPath();
        ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
        ctx.strokeStyle = wave.color;
        ctx.lineWidth = lineWidth;
        ctx.globalAlpha = opacity;
        ctx.stroke();
      }

      // Center dot fades out quickly
      const dotProgress = Math.min(1, elapsed / 300);
      if (dotProgress < 1) {
        const dotRadius = Math.max(1.5, wave.magnitude * 0.8);
        ctx.beginPath();
        ctx.arc(point.x, point.y, dotRadius, 0, Math.PI * 2);
        ctx.fillStyle = wave.color;
        ctx.globalAlpha = (1 - dotProgress);
        ctx.fill();
      }
    }

    ctx.globalAlpha = 1;
  }

  ngOnDestroy(): void {
    this.destroy();
  }

  destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    for (const cleanup of this.mapListeners) cleanup();
    this.mapListeners = [];
    this.canvas?.remove();
    this.canvas = null;
    this.ctx = null;
    this.map = null;
  }
}
