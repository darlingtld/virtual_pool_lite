import { describe, expect, it } from 'vitest';
import {
  applyChalkWear,
  computeEffectiveSafeTipRadius,
  CUE_MODEL_LIST,
  CUE_MODELS,
  DEFAULT_EQUIPPED_CUES,
  getCueModelsForSlot,
  getLegalCuesForMode,
  resolveActiveCueModelId,
  resolveCueProfile,
  sanitizeEquippedCues,
} from '../src/physics/cueKit';
import { DEFAULT_VENUE_ID, sanitizeVenueId, VENUE_LIST, VENUES } from '../src/render/venueCatalog';
import { CAREER_TOUR_STOPS } from '../src/match/careerTour';
import { PhysicsWorld, createBallState } from '../src/physics/PhysicsWorld';
import { TABLE_SPECS } from '../src/physics/tableSpecs';
import { migrateAndNormalizeSettings, SETTINGS_KEY } from '../src/GameApp';

describe('Venues & Cue Model Catalog Contracts', () => {
  it('defines all 5 procedural Venues with valid contrast/exposure bounds and sanitizes unknown IDs', () => {
    expect(VENUE_LIST).toHaveLength(5);
    for (const v of VENUE_LIST) {
      expect(v.nameZh.length).toBeGreaterThan(0);
      expect(v.nameEn.length).toBeGreaterThan(0);
      expect(v.exposure).toBeGreaterThanOrEqual(0.85);
      expect(v.exposure).toBeLessThanOrEqual(1.25);
      expect(v.fogDensity).toBeGreaterThan(0);
      expect(v.fogDensity).toBeLessThanOrEqual(0.03);
    }
    expect(sanitizeVenueId('skyline_loft')).toBe('skyline_loft');
    expect(sanitizeVenueId('unknown_room')).toBe(DEFAULT_VENUE_ID);
    expect(sanitizeVenueId(undefined)).toBe(DEFAULT_VENUE_ID);
  });

  it('defines all 8 Cue Models across 4 independent slots with authentic deflection/chalk trade-offs', () => {
    expect(CUE_MODEL_LIST).toHaveLength(8);
    expect(getCueModelsForSlot('poolPlay')).toHaveLength(4);
    expect(getCueModelsForSlot('snookerPlay')).toHaveLength(2);
    expect(getCueModelsForSlot('breakCue')).toHaveLength(1);
    expect(getCueModelsForSlot('jumpCue')).toHaveLength(1);

    // Carbon REVO has lowest squirt, but soft-tip Turquoise Heritage holds chalk best & highest safe spin
    expect(CUE_MODELS.carbon_revo.squirtDeg).toBeLessThan(CUE_MODELS.pro_ld_maple.squirtDeg);
    expect(CUE_MODELS.pro_ld_maple.squirtDeg).toBeLessThan(CUE_MODELS.classic_maple.squirtDeg);
    expect(CUE_MODELS.heritage_inlay.maxSafeTipR).toBeGreaterThan(CUE_MODELS.carbon_revo.maxSafeTipR);
    expect(CUE_MODELS.heritage_inlay.chalkWearMult).toBeLessThan(CUE_MODELS.carbon_revo.chalkWearMult);

    // Soft leather retains more chalk after an off-center hit than hard carbon tip
    const afterHeritage = applyChalkWear(1.0, 0.55, 0, 'manual', 'play_cue', false, 'heritage_inlay');
    const afterCarbon = applyChalkWear(1.0, 0.55, 0, 'manual', 'play_cue', false, 'carbon_revo');
    expect(afterHeritage).toBeGreaterThan(afterCarbon);
    expect(computeEffectiveSafeTipRadius(1.0, 'play_cue', 'heritage_inlay')).toBeCloseTo(0.8, 4);
    expect(computeEffectiveSafeTipRadius(1.0, 'play_cue', 'carbon_revo')).toBeCloseTo(0.76, 4);
  });

  it('enforces WPBSA Snooker ash-only cues and sanitizes malformed saved cue loadouts losslessly', () => {
    expect(getLegalCuesForMode('snooker')).toEqual(['play_cue']);
    const customLoadout = sanitizeEquippedCues({
      poolPlay: 'carbon_revo',
      snookerPlay: 'master_ebony_ash',
      breakCue: 'invalid_cue',
      jumpCue: 'classic_maple', // wrong slot -> must fall back to aero_jump
    });
    expect(customLoadout).toEqual({
      poolPlay: 'carbon_revo',
      snookerPlay: 'master_ebony_ash',
      breakCue: DEFAULT_EQUIPPED_CUES.breakCue,
      jumpCue: DEFAULT_EQUIPPED_CUES.jumpCue,
    });

    // Snooker always resolves to snookerPlay even if break_cue requested
    expect(resolveActiveCueModelId('break_cue', 'snooker', customLoadout)).toBe('master_ebony_ash');
    expect(resolveActiveCueModelId('play_cue', 'chinese8', customLoadout)).toBe('carbon_revo');
    expect(resolveActiveCueModelId('break_cue', 'nineBall', customLoadout)).toBe('thunder_break');
  });

  it('propagates Cue Model squirt and strike timbre directly into PhysicsWorld.applyCueStrike', () => {
    const spec = TABLE_SPECS.chinese8;
    const shootYaw = (modelId: 'classic_maple' | 'carbon_revo') => {
      const world = new PhysicsWorld(spec);
      const cue = createBallState({ id: 0, number: 0, kind: 'cue', colorHex: 0xffffff, x: -0.5, z: 0, radius: spec.ballRadius });
      world.reset([cue]);
      world.applyCueStrike(0, {
        yaw: 0,
        elevationDeg: 3.5,
        speed: 3.2,
        tipX: 0.6,
        tipY: 0,
        cueType: 'play_cue',
        cueModelId: modelId,
      });
      const b = world.getCueBall()!;
      const impact = world.getShotEvents().impacts[0];
      return { yaw: Math.atan2(b.vz, b.vx), timbre: impact?.cueTimbre };
    };

    const maple = shootYaw('classic_maple');
    const carbon = shootYaw('carbon_revo');
    expect(Math.abs(carbon.yaw)).toBeLessThan(Math.abs(maple.yaw));
    expect(maple.timbre).toBe('maple_crisp');
    expect(carbon.timbre).toBe('carbon_thock');
    expect(resolveCueProfile('play_cue', false, 'ash_heritage').timbre).toBe('ash_brass');
  });

  it('maps all 4 Career Tour stops to distinct canonical Venues', () => {
    const ids = CAREER_TOUR_STOPS.map((s) => s.venueId);
    expect(ids).toEqual(['walnut_parlor', 'brick_pool_hall', 'skyline_loft', 'crucible_arena']);
    for (const id of ids) {
      expect(id in VENUES).toBe(true);
    }
  });

  it('migrates leaffish_settings_v2 losslessly to v3, lighting up Room Presence once while preserving explicit v3 opt-outs', () => {
    const store = new Map<string, string>();
    const mockStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };

    // Simulate existing v1.2.5 player with muted SFX, pro_sim preset, skyline_loft, and carbon_revo cue
    store.set(
      'leaffish_settings_v2',
      JSON.stringify({
        mode: 'snooker',
        venueId: 'skyline_loft',
        equippedCues: { ...DEFAULT_EQUIPPED_CUES, poolPlay: 'carbon_revo' },
        realismPreset: 'pro_sim',
        soundEnabled: false,
        ambienceEnabled: false,
        sensitivity: 1.35,
        language: 'en',
      })
    );

    const migrated = migrateAndNormalizeSettings(mockStorage);
    expect(migrated.mode).toBe('snooker');
    expect(migrated.venueId).toBe('skyline_loft');
    expect(migrated.equippedCues.poolPlay).toBe('carbon_revo');
    expect(migrated.soundEnabled).toBe(false); // explicit SFX mute preserved!
    expect(migrated.sensitivity).toBeCloseTo(1.35, 5);
    expect(migrated.language).toBe('en');
    // v1.3.0 default-on Room Presence & preset-derived snookerNapMode lit up on one-time migration
    expect(migrated.ambienceEnabled).toBe(true);
    expect(migrated.roomPresenceEnabled).toBe(true);
    expect(migrated.cameraPresenceEnabled).toBe(true);
    expect(migrated.snookerNapMode).toBe('standard');
    expect(store.has(SETTINGS_KEY)).toBe(true);

    // Subsequent explicit user opt-outs saved under v3 must NOT be overwritten on reload
    store.set(
      SETTINGS_KEY,
      JSON.stringify({
        ...migrated,
        ambienceEnabled: false,
        roomPresenceEnabled: false,
        cameraPresenceEnabled: false,
        snookerNapMode: 'tournament',
      })
    );
    const reloaded = migrateAndNormalizeSettings(mockStorage);
    expect(reloaded.ambienceEnabled).toBe(false);
    expect(reloaded.roomPresenceEnabled).toBe(false);
    expect(reloaded.cameraPresenceEnabled).toBe(false);
    expect(reloaded.snookerNapMode).toBe('tournament');
  });
});
