import type {
  BallState,
  CueType,
  GameMode,
  ShotEvents,
  TableSpec,
} from '../types/game';
import { createBallState } from '../physics/PhysicsWorld';
import { POOL_BALL_COLORS, SNOOKER_BALL_COLORS } from '../physics/tableSpecs';

export type DrillTier = 'fundamentals' | 'position' | 'craft';

export interface TargetZoneSpec {
  x: number;
  z: number;
  radius: number;
}

export interface DrillLayout {
  balls: BallState[];
  initialYaw: number;
  targetZone: TargetZoneSpec | null;
  preferredCue: CueType;
  preferredElevationDeg?: number;
  tipHintZh?: string;
  tipHintEn?: string;
}

export interface DrillDefinition {
  id: string;
  tier: DrillTier;
  mode: GameMode;
  titleZh: string;
  titleEn: string;
  goalZh: string;
  goalEn: string;
  totalTrials: number;
  requiredSuccesses: number;
  /** Whether a single multi-ball layout is cleared across multiple shots vs per-trial resets */
  continuousClear: boolean;
  buildTrialLayout: (spec: TableSpec, trialIndex: number) => DrillLayout;
}

export interface DrillRunState {
  drillId: string;
  trialIndex: number; // 0-based
  successes: number;
  misses: number;
  stageStep: number; // for 2-shot position drills (0 = pot + land in zone, 1 = clear next ball)
  completed: boolean;
  passed: boolean;
  lastFeedbackZh: string;
  lastFeedbackEn: string;
  currentLayout: DrillLayout;
}

function makePoolBall(spec: TableSpec, id: number, x: number, z: number): BallState {
  return createBallState({
    id,
    number: id,
    kind: id === 0 ? 'cue' : id === 8 ? 'eight' : id === 9 ? 'nine' : id < 8 ? 'solid' : 'stripe',
    colorHex: POOL_BALL_COLORS[id] ?? 0xffffff,
    x,
    z,
    radius: spec.ballRadius,
  });
}

function makeSnookerBall(
  spec: TableSpec,
  id: number,
  number: number,
  kind: BallState['kind'],
  points: number,
  x: number,
  z: number
): BallState {
  return createBallState({
    id,
    number,
    kind,
    colorHex: SNOOKER_BALL_COLORS[number] ?? 0xb81d24,
    points,
    x,
    z,
    radius: spec.ballRadius,
  });
}

function yawTo(ax: number, az: number, bx: number, bz: number): number {
  return Math.atan2(bz - az, bx - ax);
}

export const CORE_DRILLS: DrillDefinition[] = [
  // ==================== FUNDAMENTALS ====================
  {
    id: 'stun_line',
    tier: 'fundamentals',
    mode: 'nineBall',
    titleZh: '1. 直线定杆',
    titleEn: '1. Straight Stun Shot',
    goalZh: '连续 3 杆打进直线球且白球稳停在 3D 绿色停球圈内',
    goalEn: 'Pot 3 straight shots while stopping the cue ball inside the 3D green zone',
    totalTrials: 3,
    requiredSuccesses: 3,
    continuousClear: false,
    buildTrialLayout: (spec, trial) => {
      const p = spec.pockets[2]; // TR corner
      const dx = -Math.SQRT1_2;
      const dz = Math.SQRT1_2;
      const obDist = 0.34 + trial * 0.1;
      const obX = p.x + dx * obDist;
      const obZ = p.z + dz * obDist;
      const cueX = obX + dx * (0.42 + trial * 0.08);
      const cueZ = obZ + dz * (0.42 + trial * 0.08);
      return {
        balls: [makePoolBall(spec, 0, cueX, cueZ), makePoolBall(spec, 1, obX, obZ)],
        initialYaw: yawTo(cueX, cueZ, obX, obZ),
        targetZone: { x: obX, z: obZ, radius: 0.14 },
        preferredCue: 'play_cue',
        tipHintZh: '提示：中心偏下微低杆 + 中等力度，让白球撞击瞬间呈滑动定杆',
        tipHintEn: 'Tip: Slightly below center + medium pace for a crisp stun stop',
      };
    },
  },
  {
    id: 'classic_cuts',
    tier: 'fundamentals',
    mode: 'chinese8',
    titleZh: '2. 30°/45° 经典切角',
    titleEn: '2. 30° / 45° Classic Cuts',
    goalZh: '5 颗经典切角定点球至少打进 4 颗',
    goalEn: 'Pot at least 4 of 5 classic cut-angle shots',
    totalTrials: 5,
    requiredSuccesses: 4,
    continuousClear: false,
    buildTrialLayout: (spec, trial) => {
      const sz = trial % 2 === 0 ? -1 : 1;
      const obX = 0.78 - trial * 0.07;
      const obZ = sz * (0.28 - trial * 0.03);
      const cueX = -0.15 - trial * 0.06;
      const cueZ = sz * (-0.08 + trial * 0.05);
      return {
        balls: [makePoolBall(spec, 0, cueX, cueZ), makePoolBall(spec, trial + 1, obX, obZ)],
        initialYaw: yawTo(cueX, cueZ, obX, obZ),
        targetZone: null,
        preferredCue: 'play_cue',
        tipHintZh: `第 ${trial + 1}/5 题：善用 G 键绕至目标球后看清进袋线再出杆`,
        tipHintEn: `Shot ${trial + 1}/5: Use G Target-Ball Sighting to read the cut line`,
      };
    },
  },
  {
    id: 'snooker_long',
    tier: 'fundamentals',
    mode: 'snooker',
    titleZh: '3. 斯诺克长台直球',
    titleEn: '3. 12ft Snooker Long Pots',
    goalZh: '12 尺标准球台跨台打进蓝球/粉球，5 杆至少进 3 杆',
    goalEn: 'Pot at least 3 of 5 long straight Blue/Pink shots on the 12ft table',
    totalTrials: 5,
    requiredSuccesses: 3,
    continuousClear: false,
    buildTrialLayout: (spec, trial) => {
      const isPink = trial >= 3;
      const p = trial % 2 === 0 ? spec.pockets[2] : spec.pockets[5];
      const obX = isPink ? 0.892 : 0.0;
      const obZ = 0.0;
      const dx = p.x - obX;
      const dz = p.z - obZ;
      const len = Math.hypot(dx, dz) || 1;
      const ux = dx / len;
      const uz = dz / len;
      const cueX = Math.max(-spec.halfL + 0.25, obX - ux * (1.25 + trial * 0.08));
      const cueZ = Math.max(-spec.halfW + 0.2, Math.min(spec.halfW - 0.2, obZ - uz * (1.25 + trial * 0.08)));
      const target = isPink
        ? makeSnookerBall(spec, 20, 6, 'pink', 6, obX, obZ)
        : makeSnookerBall(spec, 19, 5, 'blue', 5, obX, obZ);
      return {
        balls: [makeSnookerBall(spec, 0, 0, 'cue', 0, cueX, cueZ), target],
        initialYaw: yawTo(cueX, cueZ, obX, obZ),
        targetZone: null,
        preferredCue: 'play_cue',
        tipHintZh: '提示：按 Shift 开启超微瞄准，保持直线出杆稳稳送入顶袋',
        tipHintEn: 'Tip: Hold Shift for micro-aim and deliver a smooth straight stroke',
      };
    },
  },

  // ==================== POSITION & SPIN ====================
  {
    id: 'draw_position',
    tier: 'position',
    mode: 'nineBall',
    titleZh: '4. 低杆拉杆回位',
    titleEn: '4. Draw-Back Position',
    goalZh: '打进 1 号球并将白球拉回绿色停球区，再顺势清掉 2 号球',
    goalEn: 'Pot the 1-Ball and draw the cue ball into the green zone, then pot the 2-Ball',
    totalTrials: 1,
    requiredSuccesses: 1,
    continuousClear: true,
    buildTrialLayout: (spec) => {
      const cueX = -0.05;
      const cueZ = -0.18;
      const ob1X = 0.72;
      const ob1Z = -0.44;
      const ob2X = -0.68;
      const ob2Z = 0.34;
      return {
        balls: [
          makePoolBall(spec, 0, cueX, cueZ),
          makePoolBall(spec, 1, ob1X, ob1Z),
          makePoolBall(spec, 2, ob2X, ob2Z),
        ],
        initialYaw: yawTo(cueX, cueZ, ob1X, ob1Z),
        targetZone: { x: -0.35, z: -0.02, radius: 0.24 },
        preferredCue: 'play_cue',
        tipHintZh: '提示：按住 E 向下拉低杆（tipY ≈ -0.6），发力透球把白球拉回绿色圆圈',
        tipHintEn: 'Tip: Hold E and pull tip low (-0.6) with a firm stroke to draw into the zone',
      };
    },
  },
  {
    id: 'follow_rails',
    tier: 'position',
    mode: 'chinese8',
    titleZh: '5. 高杆跟进走位',
    titleEn: '5. Follow Around Rails',
    goalZh: '高杆打进 1 号球并跟进至绿色目标区，随后清光 2、3 号球',
    goalEn: 'Use top spin to pot #1 and follow into the green zone, then clear #2 and #3',
    totalTrials: 1,
    requiredSuccesses: 1,
    continuousClear: true,
    buildTrialLayout: (spec) => {
      const cueX = -0.62;
      const cueZ = -0.22;
      const ob1X = 0.02;
      const ob1Z = -0.48;
      const ob2X = 0.82;
      const ob2Z = -0.28;
      const ob3X = 0.82;
      const ob3Z = 0.32;
      return {
        balls: [
          makePoolBall(spec, 0, cueX, cueZ),
          makePoolBall(spec, 1, ob1X, ob1Z),
          makePoolBall(spec, 2, ob2X, ob2Z),
          makePoolBall(spec, 3, ob3X, ob3Z),
        ],
        initialYaw: yawTo(cueX, cueZ, ob1X, ob1Z),
        targetZone: { x: 0.42, z: -0.02, radius: 0.25 },
        preferredCue: 'play_cue',
        tipHintZh: '提示：按住 E 加高杆（tipY ≈ +0.55），打进中袋后顺势滑向右侧半台',
        tipHintEn: 'Tip: Hold E for top spin (+0.55) to roll naturally into the right half',
      };
    },
  },
  {
    id: 'side_english',
    tier: 'position',
    mode: 'nineBall',
    titleZh: '6. 加塞吃库走位',
    titleEn: '6. Side English Off-Rail Shape',
    goalZh: '加顺塞打进 1 号球并吃库走入停球区，随后打进 9 号球',
    goalEn: 'Pot #1 with running side off the rail into the green zone, then pot the 9-Ball',
    totalTrials: 1,
    requiredSuccesses: 1,
    continuousClear: true,
    buildTrialLayout: (spec) => {
      const cueX = -0.25;
      const cueZ = 0.15;
      const ob1X = 0.68;
      const ob1Z = -0.35;
      const ob9X = 0.65;
      const ob9Z = 0.38;
      return {
        balls: [
          makePoolBall(spec, 0, cueX, cueZ),
          makePoolBall(spec, 1, ob1X, ob1Z),
          makePoolBall(spec, 9, ob9X, ob9Z),
        ],
        initialYaw: yawTo(cueX, cueZ, ob1X, ob1Z),
        targetZone: { x: 0.18, z: 0.22, radius: 0.25 },
        preferredCue: 'play_cue',
        tipHintZh: '提示：加右塞（顺塞）让白球碰上库后迅速拉向下半台叫位 9 号球',
        tipHintEn: 'Tip: Apply right running English off the top cushion to shape on the 9-Ball',
      };
    },
  },

  // ==================== MATCH CRAFT ====================
  {
    id: 'rail_banks',
    tier: 'craft',
    mode: 'nineBall',
    titleZh: '7. 贴库与翻袋',
    titleEn: '7. Rail Cuts & Cross Banks',
    goalZh: '完成 3 题中至少 2 题翻袋进袋（球碰库后进目标袋）',
    goalEn: 'Bank at least 2 of 3 object balls cleanly off the rail into the opposite pocket',
    totalTrials: 3,
    requiredSuccesses: 2,
    continuousClear: false,
    buildTrialLayout: (spec, trial) => {
      const cueX = -0.32 + trial * 0.12;
      const cueZ = 0.22;
      const obX = 0.08 + trial * 0.06;
      const obZ = -0.36;
      return {
        balls: [makePoolBall(spec, 0, cueX, cueZ), makePoolBall(spec, 4 + trial, obX, obZ)],
        initialYaw: yawTo(cueX, cueZ, obX, obZ),
        targetZone: null,
        preferredCue: 'play_cue',
        tipHintZh: '提示：击打目标球碰顶库翻进下中袋——中等力度走标准镜像线，大力发力库边压入反弹角会变短',
        tipHintEn: 'Tip: Bank off the top rail into the bottom side pocket — medium pace tracks the mirror line; power strokes compress the nose and bank shorter',
      };
    },
  },
  {
    id: 'jump_obstacle',
    tier: 'craft',
    mode: 'nineBall',
    titleZh: '8. 跳球越障碍',
    titleEn: '8. Obstacle Jump Shot',
    goalZh: '使用跳球杆越过前方障碍球，首碰并打进目标 9 号球',
    goalEn: 'Use the Jump Cue to clear the blocker and legally pot the 9-Ball',
    totalTrials: 1,
    requiredSuccesses: 1,
    continuousClear: false,
    buildTrialLayout: (spec) => {
      const cueX = -0.58;
      const cueZ = -0.18;
      const blockerX = -0.26;
      const blockerZ = -0.24;
      const targetX = 0.56;
      const targetZ = -0.44;
      return {
        balls: [
          makePoolBall(spec, 0, cueX, cueZ),
          makePoolBall(spec, 7, blockerX, blockerZ),
          makePoolBall(spec, 9, targetX, targetZ),
        ],
        initialYaw: yawTo(cueX, cueZ, targetX, targetZ),
        targetZone: null,
        preferredCue: 'jump_cue',
        preferredElevationDeg: 26,
        tipHintZh: '提示：已自动配备跳球杆并抬杆至 26°，中心击球中等偏脆力度（约 55%–68%）跃过 7 号球稳落台面！',
        tipHintEn: 'Tip: Jump Cue equipped at 26° elevation — deliver a crisp medium (~55%–68%) center stroke to clear the 7-Ball cleanly!',
      };
    },
  },
  {
    id: 'snooker_escapes',
    tier: 'craft',
    mode: 'snooker',
    titleZh: '9. 斯诺克解球',
    titleEn: '9. Snooker 1- & 2-Rail Escapes',
    goalZh: '被彩球做死斯诺克，吃库合法解中红球不犯规（3 题过 2 题）',
    goalEn: 'Escape from behind a blocking color off the cushion to hit the Red legally (2 of 3)',
    totalTrials: 3,
    requiredSuccesses: 2,
    continuousClear: false,
    buildTrialLayout: (spec, trial) => {
      const cueX = -1.25;
      const cueZ = trial === 0 ? 0.0 : trial === 1 ? -0.18 : 0.22;
      const blockerX = -0.82;
      const blockerZ = cueZ;
      const redX = 0.65;
      const redZ = trial === 2 ? -0.25 : 0.0;
      const blocker =
        trial === 0
          ? makeSnookerBall(spec, 18, 4, 'brown', 4, blockerX, blockerZ)
          : trial === 1
            ? makeSnookerBall(spec, 17, 3, 'green', 3, blockerX, blockerZ)
            : makeSnookerBall(spec, 16, 2, 'yellow', 2, blockerX, blockerZ);
      const red = makeSnookerBall(spec, 1, 1, 'red', 1, redX, redZ);
      return {
        balls: [makeSnookerBall(spec, 0, 0, 'cue', 0, cueX, cueZ), blocker, red],
        initialYaw: yawTo(cueX, cueZ, -0.35, -spec.halfW),
        targetZone: null,
        preferredCue: 'play_cue',
        tipHintZh: '提示：利用入射角≈反射角吃顶库或底库绕过彩球，首碰红球且白球不落袋即成功',
        tipHintEn: 'Tip: Kick off the top or bottom rail around the color to hit the Red first without scratching',
      };
    },
  },
];

export function getDrillById(id: string): DrillDefinition | undefined {
  return CORE_DRILLS.find((d) => d.id === id);
}

export function startDrillRun(drill: DrillDefinition, spec: TableSpec): DrillRunState {
  const layout = drill.buildTrialLayout(spec, 0);
  return {
    drillId: drill.id,
    trialIndex: 0,
    successes: 0,
    misses: 0,
    stageStep: 0,
    completed: false,
    passed: false,
    lastFeedbackZh: layout.tipHintZh ?? drill.goalZh,
    lastFeedbackEn: layout.tipHintEn ?? drill.goalEn,
    currentLayout: layout,
  };
}

/**
 * Evaluates a completed shot against the active drill's objective and advances state cleanly.
 * Returns `{ nextState, loadNewLayout }` so GameApp knows whether to load the next trial layout.
 */
export function evaluateDrillShot(
  drill: DrillDefinition,
  state: DrillRunState,
  events: ShotEvents,
  ballsAfter: BallState[],
  spec: TableSpec
): { nextState: DrillRunState; loadNewLayout: boolean } {
  const next: DrillRunState = { ...state };
  const cue = ballsAfter.find((b) => b.id === 0);
  const scratched = events.cueBallScratched || events.jumpedOffTable.includes(0);
  const pottedIds = events.pottedBalls.map((p) => p.ballId);
  const zone = state.currentLayout.targetZone;
  const inZone =
    zone !== null &&
    cue !== undefined &&
    cue.active &&
    !cue.pocketed &&
    Math.hypot(cue.x - zone.x, cue.z - zone.z) <= zone.radius;

  // Continuous multi-shot position drills (Draw / Follow / Side English)
  if (drill.continuousClear) {
    if (scratched) {
      next.misses += 1;
      next.stageStep = 0;
      next.lastFeedbackZh = '白球落袋！按 U 键可撤回重打，或重新开始本关';
      next.lastFeedbackEn = 'Scratch! Press U to Undo & Retry, or restart drill';
      return { nextState: next, loadNewLayout: false };
    }
    const remainingObj = ballsAfter.filter((b) => b.active && !b.pocketed && b.id !== 0);
    if (state.stageStep === 0) {
      if (pottedIds.includes(1) && inZone) {
        next.stageStep = 1;
        next.currentLayout = { ...state.currentLayout, targetZone: null };
        next.lastFeedbackZh = '✓ 走位精准落入目标区！现在清掉剩余目标球即可通关';
        next.lastFeedbackEn = '✓ Perfect shape inside zone! Now clear the remaining ball(s)';
        if (remainingObj.length === 0) {
          next.successes = 1;
          next.completed = true;
          next.passed = true;
        }
        return { nextState: next, loadNewLayout: false };
      }
      if (pottedIds.includes(1) && !inZone) {
        next.lastFeedbackZh = '球已进袋但白球未停在绿色目标区 — 按 U 键立刻重打调力度/加塞！';
        next.lastFeedbackEn = 'Ball potted, but cue ball missed the green zone — Press U to retry!';
        return { nextState: next, loadNewLayout: false };
      }
      next.lastFeedbackZh = '未打进 1 号球 — 按 U 键一键撤回重打';
      next.lastFeedbackEn = 'Missed the 1-Ball — Press U to Undo & Retry';
      return { nextState: next, loadNewLayout: false };
    } else {
      if (remainingObj.length === 0) {
        next.successes = 1;
        next.completed = true;
        next.passed = true;
        next.lastFeedbackZh = '★ 走位清台完成！训练通关！';
        next.lastFeedbackEn = '★ Position & clearance complete! Drill passed!';
      } else if (pottedIds.length > 0) {
        next.lastFeedbackZh = `✓ 进袋！还剩 ${remainingObj.length} 颗目标球`;
        next.lastFeedbackEn = `✓ Potted! ${remainingObj.length} ball(s) remaining`;
      } else {
        next.lastFeedbackZh = '未进袋 — 按 U 键可重打这一杆';
        next.lastFeedbackEn = 'Missed — Press U to Undo & Retry this shot';
      }
      return { nextState: next, loadNewLayout: false };
    }
  }

  // Per-trial drills
  let trialSuccess = false;
  let failReasonZh = '未达成目标';
  let failReasonEn = 'Target not met';

  if (scratched) {
    failReasonZh = '白球落袋犯规';
    failReasonEn = 'Cue ball scratch';
  } else if (drill.id === 'stun_line') {
    trialSuccess = pottedIds.length > 0 && inZone;
    if (pottedIds.length > 0 && !inZone) {
      failReasonZh = '球进袋但白球滚出了定杆停球圈';
      failReasonEn = 'Potted, but cue ball rolled outside stun zone';
    }
  } else if (drill.id === 'rail_banks') {
    const banked = pottedIds.some((id) => events.allCushionContacts.has(id));
    trialSuccess = banked;
    if (pottedIds.length > 0 && !banked) {
      failReasonZh = '需经库边反弹翻袋进袋';
      failReasonEn = 'Ball must contact a cushion before dropping';
    }
  } else if (drill.id === 'jump_obstacle') {
    trialSuccess = events.firstContactBallId === 9 && pottedIds.includes(9);
    if (events.firstContactBallId === 7) {
      failReasonZh = '碰到了障碍 7 号球 — 试着加大抬杆角或发力跳球';
      failReasonEn = 'Clipped the blocking 7-Ball — elevate cleanly and strike crisp';
    }
  } else if (drill.id === 'snooker_escapes') {
    const hitRedFirst = events.firstContactBallId === 1;
    const hitRail = events.allCushionContacts.has(0);
    trialSuccess = hitRedFirst && hitRail;
    if (!hitRedFirst) {
      failReasonZh = '未首碰红球（被挡住或漏球）';
      failReasonEn = 'Did not contact the Red first';
    } else if (!hitRail) {
      failReasonZh = '需先吃库绕过彩球解球';
      failReasonEn = 'Must hit a cushion before contacting the Red';
    }
  } else {
    trialSuccess = pottedIds.length > 0;
  }

  if (trialSuccess) {
    next.successes += 1;
    next.lastFeedbackZh = `✓ 第 ${state.trialIndex + 1} 题成功！（${next.successes}/${drill.requiredSuccesses}）`;
    next.lastFeedbackEn = `✓ Trial ${state.trialIndex + 1} succeeded! (${next.successes}/${drill.requiredSuccesses})`;
  } else {
    next.misses += 1;
    next.lastFeedbackZh = `✕ 第 ${state.trialIndex + 1} 题未通过：${failReasonZh}（可按 U 重打或继续下一题）`;
    next.lastFeedbackEn = `✕ Trial ${state.trialIndex + 1} missed: ${failReasonEn} (Press U to retry)`;
  }

  const nextTrial = state.trialIndex + 1;
  if (nextTrial >= drill.totalTrials) {
    next.completed = true;
    next.passed = next.successes >= drill.requiredSuccesses;
    next.lastFeedbackZh = next.passed
      ? `★ 训练通关！成绩 ${next.successes}/${drill.totalTrials}`
      : `训练结束（${next.successes}/${drill.totalTrials}，需 ${drill.requiredSuccesses} 题过关）`;
    next.lastFeedbackEn = next.passed
      ? `★ Drill Passed! Score ${next.successes}/${drill.totalTrials}`
      : `Drill Finished (${next.successes}/${drill.totalTrials}, need ${drill.requiredSuccesses})`;
    return { nextState: next, loadNewLayout: false };
  }

  next.trialIndex = nextTrial;
  next.currentLayout = drill.buildTrialLayout(spec, nextTrial);
  return { nextState: next, loadNewLayout: true };
}
