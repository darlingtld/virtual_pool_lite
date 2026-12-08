import type {
  AimAssistLevel,
  BallState,
  CueType,
  GameMode,
  RealismPreset,
  TableConditionPreset,
} from '../types/game';

export interface PracticeShotSnapshot {
  balls: BallState[];
  aimYaw: number;
  tipX: number;
  tipY: number;
  elevationDeg: number;
  powerLimit: number;
  activeCue: CueType;
}

export interface SavedBallEntry {
  id: number;
  number: number;
  kind: BallState['kind'];
  colorHex: number;
  points: number;
  x: number;
  z: number;
}

export interface SavedTableSetup {
  id: string;
  name: string;
  mode: GameMode;
  tableCondition: TableConditionPreset;
  aimYaw: number;
  savedAt: number;
  balls: SavedBallEntry[];
}

const SETUPS_KEY = 'leaffish_setups_v1';
const DRILLS_KEY = 'leaffish_drills_v1';
export const MAX_UNDO_DEPTH = 10;
export const MAX_SAVED_SETUPS = 20;

export class PracticeManager {
  private undoStack: PracticeShotSnapshot[] = [];
  private savedSetups: SavedTableSetup[] = [];
  private drillStars: Record<string, number> = {};

  constructor() {
    this.savedSetups = this.loadSetups();
    this.drillStars = this.loadDrillStars();
  }

  // ==================== 10-STEP UNDO / RETRY STACK ====================

  public clearUndo(): void {
    this.undoStack = [];
  }

  public getUndoCount(): number {
    return this.undoStack.length;
  }

  public pushSnapshot(snap: PracticeShotSnapshot): void {
    const deepCopy: PracticeShotSnapshot = {
      balls: snap.balls.map((b) => ({ ...b })),
      aimYaw: snap.aimYaw,
      tipX: snap.tipX,
      tipY: snap.tipY,
      elevationDeg: snap.elevationDeg,
      powerLimit: snap.powerLimit,
      activeCue: snap.activeCue,
    };
    this.undoStack.push(deepCopy);
    if (this.undoStack.length > MAX_UNDO_DEPTH) {
      this.undoStack.shift();
    }
  }

  public popUndo(): PracticeShotSnapshot | null {
    const snap = this.undoStack.pop();
    if (!snap) return null;
    return {
      ...snap,
      balls: snap.balls.map((b) => ({ ...b })),
    };
  }

  // ==================== 20-SLOT SAVED SETUPS + JSON EXPORT/IMPORT ====================

  public getSavedSetups(): SavedTableSetup[] {
    return this.savedSetups.map((s) => ({ ...s, balls: s.balls.map((b) => ({ ...b })) }));
  }

  public saveCurrentSetup(params: {
    name: string;
    mode: GameMode;
    tableCondition: TableConditionPreset;
    aimYaw: number;
    balls: BallState[];
  }): SavedTableSetup {
    const trimmed = params.name.trim() || `Setup ${this.savedSetups.length + 1}`;
    const entry: SavedTableSetup = {
      id: `s_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      name: trimmed.slice(0, 40),
      mode: params.mode,
      tableCondition: params.tableCondition,
      aimYaw: params.aimYaw,
      savedAt: Date.now(),
      balls: params.balls
        .filter((b) => b.active && !b.pocketed)
        .map((b) => ({
          id: b.id,
          number: b.number,
          kind: b.kind,
          colorHex: b.colorHex,
          points: b.points,
          x: Math.round(b.x * 10000) / 10000,
          z: Math.round(b.z * 10000) / 10000,
        })),
    };
    this.savedSetups.unshift(entry);
    if (this.savedSetups.length > MAX_SAVED_SETUPS) {
      this.savedSetups = this.savedSetups.slice(0, MAX_SAVED_SETUPS);
    }
    this.persistSetups();
    return entry;
  }

  public deleteSetup(id: string): void {
    this.savedSetups = this.savedSetups.filter((s) => s.id !== id);
    this.persistSetups();
  }

  public exportSetupJson(setup: SavedTableSetup): string {
    return JSON.stringify({
      v: 1,
      name: setup.name,
      mode: setup.mode,
      tableCondition: setup.tableCondition,
      aimYaw: Math.round(setup.aimYaw * 10000) / 10000,
      balls: setup.balls,
    });
  }

  public importSetupJson(rawJson: string): SavedTableSetup | null {
    try {
      const parsed = JSON.parse(rawJson.trim()) as Partial<SavedTableSetup>;
      if (!parsed || !Array.isArray(parsed.balls) || parsed.balls.length === 0) return null;
      const mode: GameMode =
        parsed.mode === 'nineBall' || parsed.mode === 'snooker' ? parsed.mode : 'chinese8';
      const condition: TableConditionPreset =
        parsed.tableCondition === 'club' || parsed.tableCondition === 'pro_tight'
          ? parsed.tableCondition
          : 'tournament';
      const validBalls: SavedBallEntry[] = [];
      for (const b of parsed.balls) {
        if (
          typeof b.id !== 'number' ||
          typeof b.x !== 'number' ||
          typeof b.z !== 'number' ||
          !Number.isFinite(b.x) ||
          !Number.isFinite(b.z)
        ) {
          return null;
        }
        validBalls.push({
          id: b.id,
          number: typeof b.number === 'number' ? b.number : b.id,
          kind: b.kind ?? (b.id === 0 ? 'cue' : 'solid'),
          colorHex: typeof b.colorHex === 'number' ? b.colorHex : 0xffffff,
          points: typeof b.points === 'number' ? b.points : 0,
          x: b.x,
          z: b.z,
        });
      }
      if (!validBalls.some((b) => b.id === 0 || b.kind === 'cue')) return null;

      const entry: SavedTableSetup = {
        id: `imp_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
        name: (typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : 'Imported Setup').slice(0, 40),
        mode,
        tableCondition: condition,
        aimYaw: typeof parsed.aimYaw === 'number' && Number.isFinite(parsed.aimYaw) ? parsed.aimYaw : 0,
        savedAt: Date.now(),
        balls: validBalls,
      };
      this.savedSetups.unshift(entry);
      if (this.savedSetups.length > MAX_SAVED_SETUPS) {
        this.savedSetups = this.savedSetups.slice(0, MAX_SAVED_SETUPS);
      }
      this.persistSetups();
      return entry;
    } catch {
      return null;
    }
  }

  // ==================== DRILL MASTERY STARS ====================

  public getDrillStars(drillId: string): number {
    return this.drillStars[drillId] ?? 0;
  }

  public getAllDrillStars(): Record<string, number> {
    return { ...this.drillStars };
  }

  /**
   * Awards stars on Drill completion:
   * - 3-Star Mastery: passed with full aim-assist disabled OR under pro_sim / vp4_hardcore
   * - 2 Stars: passed cleanly with 0 misses on Club / full assist
   * - 1 Star: passed with full assist
   */
  public recordDrillCompletion(
    drillId: string,
    passed: boolean,
    misses: number,
    aimAssist: AimAssistLevel,
    realismPreset: RealismPreset
  ): number {
    if (!passed) return 0;
    const isMastery =
      aimAssist !== 'full' || realismPreset === 'pro_sim' || realismPreset === 'vp4_hardcore';
    const earned = isMastery ? 3 : misses === 0 ? 2 : 1;
    const prev = this.drillStars[drillId] ?? 0;
    if (earned > prev) {
      this.drillStars[drillId] = earned;
      this.persistDrillStars();
    }
    return earned;
  }

  private loadSetups(): SavedTableSetup[] {
    try {
      if (typeof localStorage === 'undefined') return [];
      const raw = localStorage.getItem(SETUPS_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr.slice(0, MAX_SAVED_SETUPS) : [];
    } catch {
      return [];
    }
  }

  private persistSetups(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(SETUPS_KEY, JSON.stringify(this.savedSetups));
    } catch {
      // Ignore storage errors
    }
  }

  private loadDrillStars(): Record<string, number> {
    try {
      if (typeof localStorage === 'undefined') return {};
      const raw = localStorage.getItem(DRILLS_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  private persistDrillStars(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(DRILLS_KEY, JSON.stringify(this.drillStars));
    } catch {
      // Ignore storage errors
    }
  }
}
