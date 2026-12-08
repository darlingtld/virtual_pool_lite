import type { VenueId } from '../types/game';

export interface VenueSpec {
  id: VenueId;
  nameZh: string;
  nameEn: string;
  shortZh: string;
  shortEn: string;
  taglineZh: string;
  taglineEn: string;
  swatchCss: string;
  bgHex: number;
  fogHex: number;
  fogDensity: number;
  exposure: number;
  keyColor: number;
  keyIntensity: number;
  spotColor: number;
  spotIntensity: number;
  hemiSky: number;
  hemiIntensity: number;
  cabinetTintHex: number;
  cabinetRoughness: number;
  hardwareHex: number;
  hardwareDarkHex: number;
  hardwareMetalness: number;
  hardwareRoughness: number;
}

export const DEFAULT_VENUE_ID: VenueId = 'walnut_parlor';

export const VENUES: Record<VenueId, VenueSpec> = {
  walnut_parlor: {
    id: 'walnut_parlor',
    nameZh: '经典胡桃木私人球房',
    nameEn: 'Classic Walnut Lounge',
    shortZh: '胡桃木球房',
    shortEn: 'Walnut',
    taglineZh: '3000K 暖黄三罩翡翠灯 · 胡桃木护墙板与装裱挂画',
    taglineEn: '3000K emerald glass shades · Walnut wainscoting & framed art',
    swatchCss: 'linear-gradient(135deg,#5a3520,#195f3c)',
    bgHex: 0x18110c,
    fogHex: 0x18110c,
    fogDensity: 0.02,
    exposure: 1.08,
    keyColor: 0xfff3df,
    keyIntensity: 1.35,
    spotColor: 0xfff0d6,
    spotIntensity: 3.1,
    hemiSky: 0xfff0d6,
    hemiIntensity: 0.72,
    cabinetTintHex: 0xffffff,
    cabinetRoughness: 0.42,
    hardwareHex: 0xcba04e,
    hardwareDarkHex: 0x9b7634,
    hardwareMetalness: 0.9,
    hardwareRoughness: 0.22,
  },
  skyline_loft: {
    id: 'skyline_loft',
    nameZh: '高空夜景露台 Loft',
    nameEn: 'Urban Skyline Loft',
    shortZh: '高空 Loft',
    shortEn: 'Skyline',
    taglineZh: 'L 形落地黑钢幕墙 · 城市摩天楼夜景与冷暖撞色光影',
    taglineEn: 'Floor-to-ceiling night skyline glazing · Warm table vs cool horizon',
    swatchCss: 'linear-gradient(135deg,#0f264a,#3c72b8)',
    bgHex: 0x09111f,
    fogHex: 0x0a1322,
    fogDensity: 0.017,
    exposure: 1.05,
    keyColor: 0xfff5e8,
    keyIntensity: 1.42,
    spotColor: 0xfff4e2,
    spotIntensity: 3.0,
    hemiSky: 0xb9d6ff,
    hemiIntensity: 0.64,
    cabinetTintHex: 0x4b4f58,
    cabinetRoughness: 0.34,
    hardwareHex: 0xc8d2de,
    hardwareDarkHex: 0x8d97a6,
    hardwareMetalness: 0.92,
    hardwareRoughness: 0.2,
  },
  crucible_arena: {
    id: 'crucible_arena',
    nameZh: '克鲁斯堡电视转播赛场',
    nameEn: 'Crucible Broadcast Arena',
    shortZh: '克鲁斯堡',
    shortEn: 'Crucible',
    taglineZh: '5500K 转播白光桁架 · 三面深暗阶梯看台与电子记分大屏',
    taglineEn: '5500K broadcast gantry · Dark 3-sided tiered bowl & scoreboards',
    swatchCss: 'linear-gradient(135deg,#121722,#d9b166)',
    bgHex: 0x080a0f,
    fogHex: 0x080a0f,
    fogDensity: 0.025,
    exposure: 1.15,
    keyColor: 0xf6faff,
    keyIntensity: 1.58,
    spotColor: 0xf4f9ff,
    spotIntensity: 3.4,
    hemiSky: 0xdbe8ff,
    hemiIntensity: 0.44,
    cabinetTintHex: 0x804634,
    cabinetRoughness: 0.36,
    hardwareHex: 0xd4ad5c,
    hardwareDarkHex: 0x9c7b38,
    hardwareMetalness: 0.88,
    hardwareRoughness: 0.24,
  },
  brick_pool_hall: {
    id: 'brick_pool_hall',
    nameZh: '复古红砖街头球吧',
    nameEn: 'Retro Brick Pool Hall',
    shortZh: '红砖球吧',
    shortEn: 'Brick Hall',
    taglineZh: '做旧红砖墙与露木顶梁 · 2800K 工业铁罩灯与复古霓虹牌',
    taglineEn: 'Exposed brick & timber rafters · Industrial shades & vintage neon',
    swatchCss: 'linear-gradient(135deg,#783124,#ff7448)',
    bgHex: 0x1a100c,
    fogHex: 0x1a100c,
    fogDensity: 0.018,
    exposure: 1.08,
    keyColor: 0xffebd0,
    keyIntensity: 1.38,
    spotColor: 0xffe4bc,
    spotIntensity: 3.15,
    hemiSky: 0xffd7b0,
    hemiIntensity: 0.68,
    cabinetTintHex: 0xb08a6d,
    cabinetRoughness: 0.48,
    hardwareHex: 0x997448,
    hardwareDarkHex: 0x6f5130,
    hardwareMetalness: 0.82,
    hardwareRoughness: 0.34,
  },
  timber_studio: {
    id: 'timber_studio',
    nameZh: '现代日式原木静室',
    nameEn: 'Modern Japanese Timber Studio',
    shortZh: '日式静室',
    shortEn: 'Timber',
    taglineZh: '浅桧木竖格栅与和纸障子漫射天光 · 4000K 极简线形吊灯',
    taglineEn: 'Slatted cedar & diffused shoji daylight · Minimal linear luminaire',
    swatchCss: 'linear-gradient(135deg,#c9a679,#e6dcc8)',
    bgHex: 0x26221c,
    fogHex: 0x2b2620,
    fogDensity: 0.01,
    exposure: 0.93,
    keyColor: 0xfffaf0,
    keyIntensity: 1.32,
    spotColor: 0xfff8eb,
    spotIntensity: 2.75,
    hemiSky: 0xf4ede0,
    hemiIntensity: 0.88,
    cabinetTintHex: 0xdeb98a,
    cabinetRoughness: 0.46,
    hardwareHex: 0x262523,
    hardwareDarkHex: 0x181716,
    hardwareMetalness: 0.45,
    hardwareRoughness: 0.42,
  },
};

export const VENUE_LIST: VenueSpec[] = [
  VENUES.walnut_parlor,
  VENUES.skyline_loft,
  VENUES.crucible_arena,
  VENUES.brick_pool_hall,
  VENUES.timber_studio,
];

export function sanitizeVenueId(raw: unknown): VenueId {
  if (typeof raw === 'string' && raw in VENUES) {
    return raw as VenueId;
  }
  return DEFAULT_VENUE_ID;
}
