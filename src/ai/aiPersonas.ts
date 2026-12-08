import type { AIDifficulty, AIPace } from '../types/game';

export interface AIPersona {
  tier: AIDifficulty;
  nameZh: string;
  nameEn: string;
  titleZh: string;
  titleEn: string;
  styleZh: string;
  styleEn: string;
  /** 0..1 weight toward choosing a safety/snooker when open pot score is marginal */
  safetyPropensity: number;
  /** Threshold score below which this persona strongly prefers a safety */
  safetyScoreThreshold: number;
}

export const AI_PERSONAS: Record<AIDifficulty, AIPersona> = {
  novice: {
    tier: 'novice',
    nameZh: '新手阿哲',
    nameEn: '"Steady" Leo',
    titleZh: '球房新人 · 业余组',
    titleEn: 'Lounge Newcomer',
    styleZh: '偏好直球进攻，极少防守',
    styleEn: 'Attack-minded newcomer, rarely plays safe',
    safetyPropensity: 0.1,
    safetyScoreThreshold: 12,
  },
  club: {
    tier: 'club',
    nameZh: '球房老陈',
    nameEn: '"Bankshot" Chen',
    titleZh: '俱乐部常客 · 稳健派',
    titleEn: 'Club Regular',
    styleZh: '节奏扎实，擅长基础走位与适度防守',
    styleEn: 'Balanced club player with solid safety sense',
    safetyPropensity: 0.35,
    safetyScoreThreshold: 34,
  },
  pro: {
    tier: 'pro',
    nameZh: '职业林飒',
    nameEn: '"Ice" Lin',
    titleZh: '区域巡回职业选手',
    titleEn: 'Touring Pro',
    styleZh: '精准走位与一库解球，机会不佳果断防守',
    styleEn: 'Surgical position play and disciplined safeties',
    safetyPropensity: 0.62,
    safetyScoreThreshold: 58,
  },
  master: {
    tier: 'master',
    nameZh: '大师顾衡',
    nameEn: '"The Surgeon" Gu',
    titleZh: '大师赛冠军 · 战术宗师',
    titleEn: 'Grandmaster Tactician',
    styleZh: '几乎零失误连清能力，无解防守与严密斯诺克',
    styleEn: 'Clinical run-out machine with ruthless snookers',
    safetyPropensity: 0.78,
    safetyScoreThreshold: 74,
  },
};

export function getAIPersona(tier: AIDifficulty): AIPersona {
  return AI_PERSONAS[tier];
}

export function getAIThinkDurationSec(pace: AIPace): number {
  return pace === 'fast' ? 0.45 : 1.35;
}
