import { Injectable } from '@angular/core';
import { Earthquake } from '../models/earthquake.model';

// ---------------------------------------------------------------------------
// Sound files in public/sounds/memes/  (sourced from archive.org & quicksounds)
// ---------------------------------------------------------------------------
// TIER 8+ : oh_shit.mp3, thanos.mp3
// TIER 7   : jumpscare.mp3, emotional_dmg.mp3
// TIER 6   : damn_daniel.mp3, damn.mp3
// TIER 5   : faah.mp3
// TIER 4   : airhorn.mp3, vine_boom.mp3, drama.mp3
// TIER 3   : among_us.mp3, anime_ding.mp3, nope.mp3
// TIER 2   : anime_wow.mp3, caveman_bonk.mp3, look_at_this_dude.mp3
// TIER 1   : bruh.mp3, donkey_kong_die.mp3, crazy_laugh.mp3
// TIER 0   : beep.mp3, camera_shutter.mp3, clock_tick.mp3
// ---------------------------------------------------------------------------

interface MemeTier {
  minMag: number;
  sounds: string[];
}

// Sorted from highest to lowest — first match wins
const MEME_TIERS: MemeTier[] = [
  { minMag: 8.0, sounds: ['oh_shit.mp3', 'thanos.mp3'] },
  { minMag: 7.0, sounds: ['jumpscare.mp3', 'emotional_dmg.mp3'] },
  { minMag: 6.0, sounds: ['damn_daniel.mp3', 'damn.mp3'] },
  { minMag: 5.0, sounds: ['faah.mp3'] },
  { minMag: 4.0, sounds: ['airhorn.mp3', 'vine_boom.mp3', 'drama.mp3'] },
  { minMag: 3.0, sounds: ['among_us.mp3', 'anime_ding.mp3', 'nope.mp3'] },
  { minMag: 2.0, sounds: ['anime_wow.mp3', 'caveman_bonk.mp3', 'look_at_this_dude.mp3'] },
  { minMag: 1.0, sounds: ['bruh.mp3', 'donkey_kong_die.mp3', 'crazy_laugh.mp3'] },
  { minMag: 0.0, sounds: ['beep.mp3', 'camera_shutter.mp3', 'clock_tick.mp3'] },
];

const BASE_PATH = 'sounds/memes/';

@Injectable({ providedIn: 'root' })
export class MemeAudioService {
  // Pre-load all sounds at service init so they're ready for playback
  private readonly pool = new Map<string, HTMLAudioElement>(
    MEME_TIERS.flatMap(t => t.sounds).map(file => {
      const audio = new Audio(`${BASE_PATH}${file}`);
      audio.preload = 'auto';
      return [file, audio];
    })
  );

  play(eq: Earthquake, volumePercent: number): void {
    const file = this.pickSound(eq.magnitude);
    if (!file) return;

    const source = this.pool.get(file);
    if (!source) return;

    // Clone from pool so concurrent sounds don't interrupt each other
    const audio = source.cloneNode() as HTMLAudioElement;
    audio.volume = Math.max(0, Math.min(1, volumePercent / 200));
    audio.play().catch(() => {
      // Autoplay blocked — fail silently
    });
  }

  private pickSound(mag: number): string | null {
    // Fallback to tier 0 for negative magnitudes
    const tier = MEME_TIERS.find(t => mag >= t.minMag) ?? MEME_TIERS[MEME_TIERS.length - 1];
    return tier.sounds[Math.floor(Math.random() * tier.sounds.length)];
  }
}
