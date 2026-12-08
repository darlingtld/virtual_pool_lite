/**
 * THROWAWAY UI PROTOTYPE — NOT PRODUCTION CODE
 * Question: Three structurally distinct layouts for Venue selection & the 3D Cue Rack Preview UX,
 * switchable via ?variant=A|B|C and floating bottom bar.
 */
import * as THREE from 'three';

type VariantKey = 'A' | 'B' | 'C';
type CueSlot = 'poolPlay' | 'snookerPlay' | 'breakCue' | 'jumpCue';
type CueCamFocus = 'full' | 'tip' | 'butt';

interface ProtoVenue {
  id: string;
  nameZh: string;
  nameEn: string;
  subZh: string;
  swatch: string;
}

interface ProtoCueModel {
  id: string;
  slot: CueSlot;
  nameZh: string;
  nameEn: string;
  craftZh: string;
  squirtDeg: number;
  safeSpinR: number;
  chalkHoldPct: number; // derived display metric
  powerPct: number;
  tipLabel: string;
  timbreZh: string;
  // Visual craft recipe
  shaftStyle: 'maple' | 'ld_maple' | 'carbon' | 'ash' | 'graphite';
  buttStyle: 'walnut_points' | 'turquoise_ebony' | 'burgundy_curly' | 'obsidian_red' | 'ebony_splice' | 'master_splice' | 'crimson_break' | 'midnight_jump';
  ferruleHex: number;
  ferruleMetal: number;
  tipHex: number;
  jointHex: number;
  wrapStyle: 'linen' | 'leather' | 'wrapless';
  shortJump?: boolean;
}

const VENUES: ProtoVenue[] = [
  { id: 'walnut_parlor', nameZh: '胡桃木私人球房', nameEn: 'Walnut Lounge', subZh: '3000K 暖黄三罩灯 · 复古木护墙', swatch: 'linear-gradient(135deg,#5a3520,#195f3c)' },
  { id: 'skyline_loft', nameZh: '高空夜景 Loft', nameEn: 'Skyline Loft', subZh: '黑钢幕墙城市夜景 · 冷暖撞色', swatch: 'linear-gradient(135deg,#0f264a,#3c72b8)' },
  { id: 'crucible_arena', nameZh: '克鲁斯堡赛场', nameEn: 'Crucible Arena', subZh: '5500K 转播白光 · 暗场三面看台', swatch: 'linear-gradient(135deg,#121722,#d9b166)' },
  { id: 'brick_pool_hall', nameZh: '复古红砖球吧', nameEn: 'Brick Pool Hall', subZh: '做旧红砖墙 · 复古霓虹灯牌', swatch: 'linear-gradient(135deg,#783124,#ff7448)' },
  { id: 'timber_studio', nameZh: '日式原木静室', nameEn: 'Timber Studio', subZh: '浅桧木格栅 · 和纸障子柔光', swatch: 'linear-gradient(135deg,#c9a679,#e6dcc8)' },
];

const CUE_MODELS: ProtoCueModel[] = [
  {
    id: 'classic_maple', slot: 'poolPlay', nameZh: '经典硬枫木', nameEn: 'Classic Hard Maple',
    craftZh: '蜂蜜色硬枫木 · 象牙先角 · 胡桃四插角 · 爱尔兰亚麻缠线',
    squirtDeg: 2.4, safeSpinR: 0.78, chalkHoldPct: 76, powerPct: 78, tipLabel: '中硬皮头 (M)', timbreZh: '清脆木击声',
    shaftStyle: 'maple', buttStyle: 'walnut_points', ferruleHex: 0xf4efe2, ferruleMetal: 0.05, tipHex: 0x2b6a9e, jointHex: 0xc89d4c, wrapStyle: 'linen',
  },
  {
    id: 'heritage_inlay', slot: 'poolPlay', nameZh: '绿松石手工镶嵌', nameEn: 'Turquoise Heritage',
    craftZh: '雀眼枫木 · 软皮头 · 乌木绿松石菱形镶嵌 · 压花皮把',
    squirtDeg: 2.2, safeSpinR: 0.80, chalkHoldPct: 92, powerPct: 75, tipLabel: '软皮头 (S)', timbreZh: '温润低沉',
    shaftStyle: 'maple', buttStyle: 'turquoise_ebony', ferruleHex: 0xf6f3ea, ferruleMetal: 0.05, tipHex: 0x245d8c, jointHex: 0xd9dee6, wrapStyle: 'leather',
  },
  {
    id: 'pro_ld_maple', slot: 'poolPlay', nameZh: '层压低偏职业杆', nameEn: 'Pro Laminated LD',
    craftZh: '径向拼接低偏枫木 · 细白先角 · 酒红卷纹光把 · 银环',
    squirtDeg: 1.8, safeSpinR: 0.78, chalkHoldPct: 84, powerPct: 81, tipLabel: '中硬皮头 (M)', timbreZh: '干脆清亮',
    shaftStyle: 'ld_maple', buttStyle: 'burgundy_curly', ferruleHex: 0xfaf8f2, ferruleMetal: 0.04, tipHex: 0x2b6fa8, jointHex: 0xd4dae0, wrapStyle: 'wrapless',
  },
  {
    id: 'carbon_revo', slot: 'poolPlay', nameZh: '碳纤维大师杆', nameEn: 'Apex Carbon 15K',
    craftZh: '15K 哑光黑碳纤编织 · 超薄白定位环 · 曜石黑绯红细环',
    squirtDeg: 1.45, safeSpinR: 0.76, chalkHoldPct: 68, powerPct: 84, tipLabel: '硬皮头 (H)', timbreZh: '碳纤沉稳闷脆',
    shaftStyle: 'carbon', buttStyle: 'obsidian_red', ferruleHex: 0xf5f5f5, ferruleMetal: 0.05, tipHex: 0x1e4e78, jointHex: 0xc2c8d2, wrapStyle: 'wrapless',
  },
  {
    id: 'ash_heritage', slot: 'snookerPlay', nameZh: '英式白蜡木传统杆', nameEn: 'Sheffield Ash Classic',
    craftZh: '直纹人字箭纹白蜡木 · 9.5mm 黄铜先角 · 手工四插角乌木',
    squirtDeg: 2.3, safeSpinR: 0.79, chalkHoldPct: 86, powerPct: 78, tipLabel: '9.5mm 斯诺克皮头', timbreZh: '白蜡木铜环清鸣',
    shaftStyle: 'ash', buttStyle: 'ebony_splice', ferruleHex: 0xd4a648, ferruleMetal: 0.88, tipHex: 0x2a699e, jointHex: 0xd4a648, wrapStyle: 'wrapless',
  },
  {
    id: 'master_ebony_ash', slot: 'snookerPlay', nameZh: '乌木插角大师杆', nameEn: 'Crucible Master Splice',
    craftZh: '细密箭纹白蜡木 · 9.2mm 拉丝铜先角 · 翠绿金线深插角',
    squirtDeg: 1.9, safeSpinR: 0.78, chalkHoldPct: 80, powerPct: 81, tipLabel: '9.2mm 竞赛皮头', timbreZh: '通透金属清响',
    shaftStyle: 'ash', buttStyle: 'master_splice', ferruleHex: 0xdfb458, ferruleMetal: 0.9, tipHex: 0x255b8a, jointHex: 0xdfb458, wrapStyle: 'wrapless',
  },
  {
    id: 'thunder_break', slot: 'breakCue', nameZh: '酚醛重型冲球杆', nameEn: 'Thunder Phenolic Break',
    craftZh: '暗石墨硬前肢 · 黑先角+琥珀酚醛硬头 · 暗红防滑胶把',
    squirtDeg: 2.8, safeSpinR: 0.58, chalkHoldPct: 50, powerPct: 98, tipLabel: '酚醛硬头', timbreZh: '高爆脆裂冲球声',
    shaftStyle: 'graphite', buttStyle: 'crimson_break', ferruleHex: 0x1c1a19, ferruleMetal: 0.12, tipHex: 0xc27228, jointHex: 0xcbd1d9, wrapStyle: 'leather',
  },
  {
    id: 'aero_jump', slot: 'jumpCue', nameZh: '碳纤短柄跳球杆', nameEn: 'Aero Carbon Jump',
    craftZh: '1.06m 碳纤短前肢 · 深色 G10 跳头 · 银色快拆中轮 · 午夜蓝短把',
    squirtDeg: 2.4, safeSpinR: 0.50, chalkHoldPct: 45, powerPct: 86, tipLabel: 'G10 跳球硬头', timbreZh: '高频清脆弹跳音',
    shaftStyle: 'carbon', buttStyle: 'midnight_jump', ferruleHex: 0x20242c, ferruleMetal: 0.15, tipHex: 0x16181c, jointHex: 0xdce2ea, wrapStyle: 'wrapless', shortJump: true,
  },
];

// ---------- Procedural Cylindrical Cue Texture Generator ----------

function createShaftTexture(style: ProtoCueModel['shaftStyle']): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  if (style === 'carbon') {
    ctx.fillStyle = '#191b20';
    ctx.fillRect(0, 0, 512, 128);
    // 15K diagonal twill weave
    for (let y = 0; y < 128; y += 6) {
      for (let x = 0; x < 512; x += 6) {
        const bright = ((x + y) / 6) % 2 === 0;
        ctx.fillStyle = bright ? 'rgba(72,78,88,0.42)' : 'rgba(12,13,16,0.55)';
        ctx.fillRect(x, y, 4, 4);
      }
    }
  } else if (style === 'graphite') {
    const g = ctx.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, '#2a2829');
    g.addColorStop(0.5, '#3b3839');
    g.addColorStop(1, '#232122');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 128);
  } else if (style === 'ash') {
    ctx.fillStyle = '#ebd4a2';
    ctx.fillRect(0, 0, 512, 128);
    // Authentic English ash chevron / arrow grain
    ctx.strokeStyle = 'rgba(138, 102, 54, 0.36)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 11; i++) {
      const x = 35 + i * 44;
      ctx.beginPath();
      ctx.moveTo(x - 28, 0);
      ctx.lineTo(x, 64);
      ctx.lineTo(x - 28, 128);
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = style === 'ld_maple' ? '#edd5a8' : '#e4c28e';
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = style === 'ld_maple' ? 'rgba(150, 114, 68, 0.22)' : 'rgba(148, 104, 54, 0.16)';
    for (let y = 0; y < 128; y += style === 'ld_maple' ? 12 : 7) {
      ctx.fillRect(0, y, 512, style === 'ld_maple' ? 1.5 : 2);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createButtTexture(style: ProtoCueModel['buttStyle']): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  const palettes: Record<ProtoCueModel['buttStyle'], { base: string; point: string; accent: string; ring: string }> = {
    walnut_points: { base: '#3d2417', point: '#1b100b', accent: '#c99b4a', ring: '#e8d7b0' },
    turquoise_ebony: { base: '#151317', point: '#27b8b0', accent: '#f3ede0', ring: '#d8dfe8' },
    burgundy_curly: { base: '#5a1622', point: '#340b12', accent: '#e5ecf4', ring: '#d5dde6' },
    obsidian_red: { base: '#121418', point: '#262932', accent: '#df3b3b', ring: '#c9d0da' },
    ebony_splice: { base: '#141212', point: '#b53a28', accent: '#e5c686', ring: '#d4a648' },
    master_splice: { base: '#121413', point: '#1d7850', accent: '#ecc45e', ring: '#dfb458' },
    crimson_break: { base: '#3c1412', point: '#191414', accent: '#d87b32', ring: '#c8cfd8' },
    midnight_jump: { base: '#182438', point: '#0e1624', accent: '#5db7ff', ring: '#dce4ef' },
  };
  const p = palettes[style];
  ctx.fillStyle = p.base;
  ctx.fillRect(0, 0, 512, 256);

  // 4 traditional spliced points / diamond inlays around circumference
  for (let i = 0; i < 4; i++) {
    const cy = 32 + i * 64;
    ctx.fillStyle = p.accent;
    ctx.beginPath();
    ctx.moveTo(20, cy);
    ctx.lineTo(255, cy - 22);
    ctx.lineTo(255, cy + 22);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = p.point;
    ctx.beginPath();
    ctx.moveTo(46, cy);
    ctx.lineTo(255, cy - 16);
    ctx.lineTo(255, cy + 16);
    ctx.closePath();
    ctx.fill();

    // Butt sleeve diamond inlay
    ctx.fillStyle = style === 'turquoise_ebony' ? p.point : p.accent;
    ctx.beginPath();
    ctx.moveTo(390, cy - 10);
    ctx.lineTo(426, cy);
    ctx.lineTo(390, cy + 10);
    ctx.lineTo(354, cy);
    ctx.closePath();
    ctx.fill();
  }

  // Decorative collar ringwork
  ctx.fillStyle = p.ring;
  ctx.fillRect(4, 0, 8, 256);
  ctx.fillRect(320, 0, 6, 256);
  ctx.fillRect(486, 0, 8, 256);

  // Snooker maker badge
  if (style === 'ebony_splice' || style === 'master_splice') {
    ctx.fillStyle = p.ring;
    ctx.fillRect(435, 108, 38, 40);
    ctx.fillStyle = '#181410';
    ctx.fillRect(441, 114, 26, 28);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------- Mini Interactive 3D Cue Viewer ----------

class CuePreviewRenderer {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(34, 2.2, 0.02, 10);
  private cueGroup = new THREE.Group();
  private rotY = 0.25;
  private rotX = 0.08;
  private dragging = false;
  private lastX = 0;
  private raf = 0;
  private focus: CueCamFocus = 'full';

  constructor(container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(container.clientWidth || 480, container.clientHeight || 215);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.25;
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    this.scene.add(new THREE.HemisphereLight(0xfff4e0, 0x241a12, 1.1));
    const key = new THREE.DirectionalLight(0xfff7ea, 2.1);
    key.position.set(1.2, 2.0, 2.4);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x9ec6ff, 0.85);
    rim.position.set(-1.8, -0.6, -1.6);
    this.scene.add(rim);
    this.scene.add(this.cueGroup);

    const el = this.renderer.domElement;
    el.addEventListener('mousedown', (e) => {
      this.dragging = true;
      this.lastX = e.clientX;
    });
    window.addEventListener('mousemove', (e) => {
      if (!this.dragging) return;
      this.rotY += (e.clientX - this.lastX) * 0.012;
      this.lastX = e.clientX;
    });
    window.addEventListener('mouseup', () => {
      this.dragging = false;
    });

    const loop = () => {
      this.raf = requestAnimationFrame(loop);
      if (!this.dragging) this.rotY += 0.008;
      this.cueGroup.rotation.x = this.rotX;
      this.cueGroup.rotation.y = Math.sin(this.rotY * 0.45) * 0.14;
      this.cueGroup.children.forEach((ch) => {
        ch.rotation.x = this.rotY;
      });
      if (this.focus === 'full') {
        this.camera.position.set(0, 0.04, 1.48);
        this.camera.lookAt(0, 0, 0);
      } else if (this.focus === 'tip') {
        this.camera.position.set(0.55, 0.03, 0.42);
        this.camera.lookAt(0.55, 0, 0);
      } else {
        this.camera.position.set(-0.42, 0.03, 0.56);
        this.camera.lookAt(-0.42, 0, 0);
      }
      this.renderer.render(this.scene, this.camera);
    };
    this.raf = requestAnimationFrame(loop);
  }

  public setFocus(f: CueCamFocus): void {
    this.focus = f;
  }

  public setCue(model: ProtoCueModel): void {
    while (this.cueGroup.children.length > 0) {
      const c = this.cueGroup.children[0];
      this.cueGroup.remove(c);
      c.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
          else o.material.dispose();
        }
      });
    }

    const pivot = new THREE.Group();
    const shaftTex = createShaftTexture(model.shaftStyle);
    const buttTex = createButtTexture(model.buttStyle);

    const tipMat = new THREE.MeshStandardMaterial({ color: model.tipHex, roughness: 0.78 });
    const ferruleMat = new THREE.MeshStandardMaterial({
      color: model.ferruleHex,
      roughness: 0.24,
      metalness: model.ferruleMetal,
    });
    const shaftMat = new THREE.MeshStandardMaterial({
      map: shaftTex,
      roughness: model.shaftStyle === 'carbon' ? 0.28 : 0.3,
      metalness: model.shaftStyle === 'carbon' ? 0.18 : 0.04,
    });
    const jointMat = new THREE.MeshStandardMaterial({ color: model.jointHex, roughness: 0.2, metalness: 0.9 });
    const buttMat = new THREE.MeshPhysicalMaterial({
      map: buttTex,
      roughness: 0.22,
      clearcoat: 0.72,
      clearcoatRoughness: 0.16,
    });
    const wrapMat = new THREE.MeshStandardMaterial({
      color: model.wrapStyle === 'linen' ? 0x1b1919 : 0x221814,
      roughness: model.wrapStyle === 'linen' ? 0.85 : 0.55,
    });
    const bumperMat = new THREE.MeshStandardMaterial({ color: 0x121214, roughness: 0.9 });

    const totalLen = model.shortJump ? 1.06 : 1.44;
    let x = totalLen * 0.5;
    const addCyl = (rFront: number, rBack: number, len: number, mat: THREE.Material) => {
      const g = new THREE.CylinderGeometry(rFront, rBack, len, 28);
      g.rotateZ(-Math.PI / 2);
      const m = new THREE.Mesh(g, mat);
      m.position.x = x - len * 0.5;
      pivot.add(m);
      x -= len;
    };

    const tipR = model.slot === 'snookerPlay' ? 0.0085 : 0.011;
    addCyl(tipR * 0.92, tipR, 0.014, tipMat);
    addCyl(tipR, tipR + 0.0007, model.slot === 'snookerPlay' ? 0.022 : 0.032, ferruleMat);
    addCyl(tipR + 0.0007, 0.017, totalLen * 0.48, shaftMat);
    addCyl(0.017, 0.0175, 0.026, jointMat);
    if (model.wrapStyle === 'wrapless') {
      addCyl(0.0175, 0.024, totalLen * 0.44, buttMat);
    } else {
      addCyl(0.0175, 0.0205, totalLen * 0.16, buttMat);
      addCyl(0.0205, 0.0228, totalLen * 0.19, wrapMat);
      addCyl(0.0228, 0.0245, totalLen * 0.09, buttMat);
    }
    addCyl(0.0245, 0.023, 0.02, jointMat);
    addCyl(0.023, 0.02, 0.024, bumperMat);

    this.cueGroup.add(pivot);
  }

  public dispose(): void {
    cancelAnimationFrame(this.raf);
    this.renderer.dispose();
  }
}

// ---------- Interactive Prototype State ----------

const params = new URLSearchParams(window.location.search);
const VARIANTS: Array<{ key: VariantKey; label: string }> = [
  { key: 'A', label: 'A (沉浸式展柜分栏球杆房 + 大厅顶条球室)' },
  { key: 'B', label: 'B (右侧透明抽屉 · 球室/球杆双切)' },
  { key: 'C', label: 'C (大厅双页签整合 · 场馆与装备工作台)' },
];
let variantIdx = Math.max(0, VARIANTS.findIndex((v) => v.key === (params.get('variant') as VariantKey)));
let selectedVenueId = 'skyline_loft';
let activeSlot: CueSlot = 'poolPlay';
let selectedCueId = 'carbon_revo';
let camFocus: CueCamFocus = 'full';
let drawerTab: 'venues' | 'cues' = 'cues';
const equipped: Record<CueSlot, string> = {
  poolPlay: 'classic_maple',
  snookerPlay: 'ash_heritage',
  breakCue: 'thunder_break',
  jumpCue: 'aero_jump',
};
let activePreview: CuePreviewRenderer | null = null;

function slotLabel(s: CueSlot): string {
  if (s === 'poolPlay') return '美式/中八打杆 (4)';
  if (s === 'snookerPlay') return '斯诺克专杆 (2)';
  if (s === 'breakCue') return '冲球杆 (1)';
  return '跳球杆 (1)';
}

function renderCueStatsHtml(cue: ProtoCueModel): string {
  const ldPct = Math.round(Math.max(15, Math.min(100, ((3.0 - cue.squirtDeg) / 1.75) * 100)));
  const spinPct = Math.round((cue.safeSpinR / 0.82) * 100);
  const isEq = equipped[cue.slot] === cue.id;
  return `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
      <div>
        <div style="font-size:16px;font-weight:700;color:var(--gold-bright)">${cue.nameZh}</div>
        <div style="font-size:11px;color:var(--muted)">${cue.nameEn} · ${cue.tipLabel}</div>
      </div>
      <span class="lobby-badge ${isEq ? 'green' : ''}">${isEq ? '✓ 已装备' : '可装备'}</span>
    </div>
    <p style="font-size:11.5px;color:#d6cbb8;line-height:1.4">${cue.craftZh}</p>
    <div style="display:flex;flex-direction:column;gap:6px;margin-top:2px">
      <div class="stat-bar-row"><span>低偏转控线</span><div class="stat-track"><div class="stat-fill" style="width:${ldPct}%"></div></div><span class="stat-val">${cue.squirtDeg.toFixed(2)}°</span></div>
      <div class="stat-bar-row"><span>加塞容错</span><div class="stat-track"><div class="stat-fill" style="width:${spinPct}%"></div></div><span class="stat-val">${cue.safeSpinR.toFixed(2)}R</span></div>
      <div class="stat-bar-row"><span>巧粉保持</span><div class="stat-track"><div class="stat-fill" style="width:${cue.chalkHoldPct}%"></div></div><span class="stat-val">${cue.chalkHoldPct}%</span></div>
      <div class="stat-bar-row"><span>击球传导</span><div class="stat-track"><div class="stat-fill" style="width:${cue.powerPct}%"></div></div><span class="stat-val">${cue.powerPct}%</span></div>
    </div>
    <div style="display:flex;align-items:center;justify-content:space-between;margin-top:auto;padding-top:6px;border-top:1px solid rgba(255,255,255,0.08)">
      <span style="font-size:11px;color:var(--muted)">击球音色: <b style="color:var(--text)">${cue.timbreZh}</b></span>
      <button class="${isEq ? 'btn-secondary' : 'btn-primary'}" id="btn-equip" style="padding:7px 14px;font-size:12px">${isEq ? '当前已装备' : '装备到此槽位'}</button>
    </div>
  `;
}

function render(): void {
  if (activePreview) {
    activePreview.dispose();
    activePreview = null;
  }
  const v = VARIANTS[variantIdx];
  const u = new URL(window.location.href);
  u.searchParams.set('variant', v.key);
  window.history.replaceState({}, '', u.toString());
  document.getElementById('sw-label')!.textContent = v.label;

  const slotCues = CUE_MODELS.filter((c) => c.slot === activeSlot);
  const currentCue = CUE_MODELS.find((c) => c.id === selectedCueId) ?? slotCues[0];
  selectedCueId = currentCue.id;
  const root = document.getElementById('proto-root')!;

  const stageHtml = `
    <div class="cue-stage-wrap">
      <div id="cue-3d-host" style="width:100%;height:100%"></div>
      <div class="cue-cam-bar">
        <button class="cue-cam-chip ${camFocus === 'full' ? 'active' : ''}" data-focus="full">全杆视角</button>
        <button class="cue-cam-chip ${camFocus === 'tip' ? 'active' : ''}" data-focus="tip">皮头与先角</button>
        <button class="cue-cam-chip ${camFocus === 'butt' ? 'active' : ''}" data-focus="butt">后把镶嵌</button>
      </div>
      <span class="cue-stage-hint">左右拖动 360° 赏析</span>
    </div>
  `;

  const slotTabsHtml = `
    <div class="menu-tabs" style="margin-bottom:8px">
      ${(['poolPlay', 'snookerPlay', 'breakCue', 'jumpCue'] as CueSlot[])
        .map((s) => `<button class="menu-tab ${activeSlot === s ? 'active' : ''}" data-slot="${s}">${slotLabel(s)}</button>`)
        .join('')}
    </div>
  `;

  if (v.key === 'A') {
    root.innerHTML = `
      <div class="modal-card va-shell">
        <div class="modal-header lobby-header">
          <div>
            <h1 class="brand-title">球室与 3D 球杆房 · Variant A</h1>
            <p class="brand-sub">大厅顶部一排 5 座球室快捷切换条 + 独立沉浸式 3D 球杆展柜弹窗</p>
          </div>
          <div class="lobby-top-actions">
            <span class="lobby-badge">当前球室: ${VENUES.find((x) => x.id === selectedVenueId)?.nameZh}</span>
            <button class="btn-secondary lobby-top-btn">← 返回开局大厅</button>
          </div>
        </div>
        <div class="lobby-section-head">
          <span class="sec-label">球室场馆快捷切换条（嵌入大厅与球杆房顶部，点击实时切换 3D 球房）</span>
        </div>
        <div class="va-venue-strip">
          ${VENUES.map(
            (vn) => `
            <button class="va-venue-pill ${selectedVenueId === vn.id ? 'active' : ''}" data-venue="${vn.id}">
              <span class="va-swatch" style="background:${vn.swatch}"></span>
              <div>
                <div style="font-size:12px;font-weight:700">${vn.nameZh}</div>
                <div style="font-size:10px;color:var(--muted)">${vn.nameEn}</div>
              </div>
            </button>`
          ).join('')}
        </div>
        ${slotTabsHtml}
        <div class="va-cue-split">
          ${stageHtml}
          <div class="va-spec-panel">${renderCueStatsHtml(currentCue)}</div>
        </div>
        <div class="va-cue-grid">
          ${slotCues
            .map(
              (c) => `
            <button class="cue-mini-card ${c.id === currentCue.id ? 'selected' : ''} ${equipped[c.slot] === c.id ? 'equipped' : ''}" data-cue="${c.id}">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <b style="font-size:12.5px;color:var(--gold-bright)">${c.nameZh}</b>
                ${equipped[c.slot] === c.id ? '<span class="eq-pill">● 装备中</span>' : ''}
              </div>
              <span style="font-size:10.5px;color:var(--muted)">${c.tipLabel} · 偏转 ${c.squirtDeg}°</span>
            </button>`
            )
            .join('')}
        </div>
      </div>
    `;
  } else if (v.key === 'B') {
    root.innerHTML = `
      <div class="vb-stage-fake">
        <div class="vb-backdrop-note">
          <b style="color:var(--gold-bright)">Variant B · 右侧半透明装备抽屉</b><br/>
          左侧 65% 空间保留完整 3D 球房实时视野（切球室时直接看到左半屏球房光影切换），右侧 440px 抽屉内切换「球室 / 球杆」。
        </div>
      </div>
      <div class="vb-drawer">
        <div class="modal-header" style="margin-bottom:4px;padding-bottom:10px">
          <h2 class="brand-title" style="font-size:18px">场馆与球杆抽屉</h2>
          <button class="lang-toggle" data-drawer-tab="${drawerTab === 'cues' ? 'venues' : 'cues'}">${drawerTab === 'cues' ? '切换看球室 (5)' : '切换看球杆 (8)'}</button>
        </div>
        ${
          drawerTab === 'venues'
            ? `<div class="vc-venue-list">${VENUES.map(
                (vn) => `
                <button class="vc-venue-row ${selectedVenueId === vn.id ? 'active' : ''}" data-venue="${vn.id}">
                  <span class="va-swatch" style="background:${vn.swatch};width:32px;height:32px"></span>
                  <div>
                    <div style="font-size:13px;font-weight:700;color:var(--gold-bright)">${vn.nameZh}</div>
                    <div style="font-size:11px;color:var(--muted)">${vn.subZh}</div>
                  </div>
                </button>`
              ).join('')}</div>`
            : `${slotTabsHtml}${stageHtml}<div class="va-spec-panel">${renderCueStatsHtml(currentCue)}</div>
               <div style="display:grid;grid-template-columns:1fr 1fr;gap:7px">
                 ${slotCues
                   .map(
                     (c) => `<button class="cue-mini-card ${c.id === currentCue.id ? 'selected' : ''}" data-cue="${c.id}">
                       <b style="font-size:12px;color:var(--gold-bright)">${c.nameZh}</b>
                       <span style="font-size:10px;color:var(--muted)">${equipped[c.slot] === c.id ? '● 已装备' : c.tipLabel}</span>
                     </button>`
                   )
                   .join('')}
               </div>`
        }
      </div>
    `;
  } else {
    root.innerHTML = `
      <div class="modal-card vc-shell">
        <div class="modal-header lobby-header">
          <div>
            <h1 class="brand-title">LeaffishPool · Variant C</h1>
            <p class="brand-sub">大厅顶部双页签：「开局选模式」 vs 「球室与球杆工作台」同屏左右对照</p>
          </div>
          <div class="lobby-top-actions">
            <button class="lobby-chip">开局选模式</button>
            <button class="lobby-chip active">球室与球杆库 (5 / 8)</button>
          </div>
        </div>
        <div class="vc-cols">
          <div>
            <div class="sec-label" style="margin-bottom:8px">球室场馆 (5)</div>
            <div class="vc-venue-list">
              ${VENUES.map(
                (vn) => `
                <button class="vc-venue-row ${selectedVenueId === vn.id ? 'active' : ''}" data-venue="${vn.id}">
                  <span class="va-swatch" style="background:${vn.swatch};width:28px;height:28px"></span>
                  <div>
                    <div style="font-size:12.5px;font-weight:700;color:var(--gold-bright)">${vn.nameZh}</div>
                    <div style="font-size:10.5px;color:var(--muted)">${vn.subZh}</div>
                  </div>
                </button>`
              ).join('')}
            </div>
          </div>
          <div style="display:flex;flex-direction:column;gap:8px">
            ${slotTabsHtml}
            ${stageHtml}
            <div class="va-spec-panel">${renderCueStatsHtml(currentCue)}</div>
            <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px">
              ${slotCues
                .map(
                  (c) => `<button class="cue-mini-card ${c.id === currentCue.id ? 'selected' : ''} ${equipped[c.slot] === c.id ? 'equipped' : ''}" data-cue="${c.id}">
                    <b style="font-size:12px;color:var(--gold-bright)">${c.nameZh}</b>
                    <span style="font-size:10px;color:var(--muted)">${equipped[c.slot] === c.id ? '● 已装备 · ' : ''}${c.tipLabel}</span>
                  </button>`
                )
                .join('')}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // Mount interactive 3D Cue Viewer if present in DOM
  const host3d = document.getElementById('cue-3d-host');
  if (host3d) {
    activePreview = new CuePreviewRenderer(host3d);
    activePreview.setCue(currentCue);
    activePreview.setFocus(camFocus);
  }

  root.querySelectorAll<HTMLButtonElement>('[data-venue]').forEach((b) =>
    b.addEventListener('click', () => {
      selectedVenueId = b.dataset.venue!;
      render();
    })
  );
  root.querySelectorAll<HTMLButtonElement>('[data-slot]').forEach((b) =>
    b.addEventListener('click', () => {
      activeSlot = b.dataset.slot as CueSlot;
      selectedCueId = equipped[activeSlot];
      render();
    })
  );
  root.querySelectorAll<HTMLButtonElement>('[data-cue]').forEach((b) =>
    b.addEventListener('click', () => {
      selectedCueId = b.dataset.cue!;
      render();
    })
  );
  root.querySelectorAll<HTMLButtonElement>('[data-focus]').forEach((b) =>
    b.addEventListener('click', () => {
      camFocus = b.dataset.focus as CueCamFocus;
      activePreview?.setFocus(camFocus);
      render();
    })
  );
  root.querySelector('#btn-equip')?.addEventListener('click', () => {
    equipped[currentCue.slot] = currentCue.id;
    render();
  });
  root.querySelectorAll<HTMLButtonElement>('[data-drawer-tab]').forEach((b) =>
    b.addEventListener('click', () => {
      drawerTab = b.dataset.drawerTab as 'venues' | 'cues';
      render();
    })
  );
}

function stepVariant(delta: number): void {
  variantIdx = (variantIdx + delta + VARIANTS.length) % VARIANTS.length;
  render();
}
document.getElementById('sw-prev')!.addEventListener('click', () => stepVariant(-1));
document.getElementById('sw-next')!.addEventListener('click', () => stepVariant(1));
window.addEventListener('keydown', (e) => {
  if (e.code === 'ArrowLeft') stepVariant(-1);
  else if (e.code === 'ArrowRight') stepVariant(1);
});

(window as unknown as Record<string, unknown>).__protoCueRack = {
  setVariant: (key: VariantKey, cueId?: string) => {
    const idx = VARIANTS.findIndex((x) => x.key === key);
    if (idx >= 0) variantIdx = idx;
    if (cueId) {
      const found = CUE_MODELS.find((c) => c.id === cueId);
      if (found) {
        activeSlot = found.slot;
        selectedCueId = found.id;
      }
    }
    render();
  },
};

render();
