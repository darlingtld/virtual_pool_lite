import * as THREE from 'three';
import type { BallState, FeltTheme, TableSpec, VenueId } from '../types/game';
import { buildCushionGeometry, queryPocketLip } from '../physics/cushionGeometry';
import { POCKET_SETTLE_Y } from '../physics/PhysicsWorld';
import { SNOOKER_SPOTS } from '../physics/tableSpecs';
import { CUSHION_THICK, getTableRailHeights, WOOD_BORDER } from '../physics/cueClearance';
import {
  createArchitecturalWallTexture,
  createBrickTextures,
  createBrushedMetalNormalMap,
  createChalkboardTexture,
  createDartboardTexture,
  createFeltTextures,
  createHardwoodFloorTexture,
  createNeonSignTexture,
  createParlorArtworkTexture,
  createPebbledLeatherNormalMap,
  createPoolBallTexture,
  createRugTexture,
  createScoreboardTexture,
  createShojiTexture,
  createSkylineTexture,
  createSnookerBallTexture,
  createSponsorBannerTexture,
  createSumiScrollTexture,
  createVenueEnvironment,
  createWalnutTexture,
  drawBaseTablePatina,
  drawScoreboardCanvas,
  FELT_PALETTES,
  stampClothBurnishMarks,
  type BroadcastScoreboardState,
  type BurnishSkidSegment,
  type FeltTextureSet,
  type SurfaceTextureSet,
} from './ProceduralTextures';
import { CueStickMesh } from './CueStickMesh';
import { DEFAULT_VENUE_ID, VENUES } from './venueCatalog';
export class LoungeScene {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly cueStick = new CueStickMesh();

  private readonly tableRoot = new THREE.Group();
  private readonly ballsRoot = new THREE.Group();
  private readonly roomRoot = new THREE.Group();
  private readonly lampFixtureRoot = new THREE.Group();
  private readonly lightingRoot = new THREE.Group();
  private readonly pocketMarkersRoot = new THREE.Group();
  private readonly targetRingsRoot = new THREE.Group();
  private readonly ballMeshes = new Map<number, THREE.Mesh>();
  private readonly ballShadowMeshes = new Map<number, THREE.Mesh>();
  private readonly ballMaterials = new Map<number, THREE.MeshPhysicalMaterial>();
  private readonly pocketMarkerMeshes: THREE.Mesh[] = [];
  private readonly targetRingMeshes = new Map<number, THREE.Mesh>();
  private targetRingSpecRadius = 0;

  private readonly walnutTextures: {
    map: THREE.CanvasTexture;
    roughnessMap: THREE.CanvasTexture;
    normalMap: THREE.CanvasTexture;
  };
  private readonly leatherNormalMap: THREE.CanvasTexture;
  private readonly metalNormalMap: THREE.CanvasTexture;
  private readonly floorTexture: THREE.CanvasTexture;
  private readonly shadowBlobTexture: THREE.CanvasTexture;
  private readonly pocketWellTexture: THREE.CanvasTexture;
  private readonly venueTextures = new Map<string, THREE.CanvasTexture>();
  private readonly venueTextureSets = new Map<string, SurfaceTextureSet>();
  private readonly sharedPmrem: THREE.PMREMGenerator;
  private readonly sceneEnvCache = new Map<string, THREE.WebGLRenderTarget>();
  private readonly fallbackVenueEnvs = new Map<VenueId, THREE.WebGLRenderTarget>();
  private readonly dustMotesMesh: THREE.InstancedMesh;
  private readonly dustMoteUniforms = {
    uTime: { value: 0 },
    uOpacity: { value: 0.34 },
    uColor: { value: new THREE.Color(0xfff0d4) },
  };
  private readonly volumetricCones: THREE.ShaderMaterial[] = [];
  private readonly feltTextureCache = new Map<string, FeltTextureSet>();
  private feltTextures: FeltTextureSet | null = null;
  private feltTextureKey = '';
  private roomPresenceEnabled = true;
  private lastLampOpacity = 1;
  private lastScoreboardSig = '';

  // Per-venue living detail references (zero allocations per frame)
  private parlorClockMinuteHand: THREE.Object3D | null = null;
  private parlorClockSecondHand: THREE.Object3D | null = null;
  private parlorSconceMaterials: THREE.MeshStandardMaterial[] = [];
  private neonSignMaterials: THREE.MeshBasicMaterial[] = [];
  private neonAccentLights: THREE.PointLight[] = [];
  private skylineBeaconMats: THREE.MeshBasicMaterial[] = [];
  private shojiSwayMaterials: THREE.MeshStandardMaterial[] = [];

  private ballInHandRing: THREE.Mesh;
  private practiceZoneGroup = new THREE.Group();
  private practiceZoneDisc: THREE.Mesh;
  private practiceZoneRing: THREE.Mesh;
  private currentSpec: TableSpec | null = null;
  private currentFeltTheme: FeltTheme = 'tournament_green';
  private currentVenueId: VenueId = DEFAULT_VENUE_ID;
  private raycaster = new THREE.Raycaster();
  private slatePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  constructor(container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(container.clientWidth || 1280, container.clientHeight || 800);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(VENUES[DEFAULT_VENUE_ID].bgHex);
    this.scene.fog = new THREE.FogExp2(VENUES[DEFAULT_VENUE_ID].fogHex, VENUES[DEFAULT_VENUE_ID].fogDensity);

    this.sharedPmrem = new THREE.PMREMGenerator(this.renderer);
    this.sharedPmrem.compileCubemapShader();
    const initEnv = this.getFallbackVenueEnv(DEFAULT_VENUE_ID);
    this.scene.environment = initEnv.texture;

    this.camera = new THREE.PerspectiveCamera(
      42,
      (container.clientWidth || 1280) / (container.clientHeight || 800),
      0.03,
      40
    );

    this.walnutTextures = createWalnutTexture();
    this.leatherNormalMap = createPebbledLeatherNormalMap();
    this.metalNormalMap = createBrushedMetalNormalMap();
    this.floorTexture = createHardwoodFloorTexture();
    this.shadowBlobTexture = this.createContactShadowTexture();
    this.pocketWellTexture = this.createPocketWellTexture();
    this.dustMotesMesh = this.createDustMotesField();
    this.scene.add(this.dustMotesMesh);
    this.scene.add(this.roomRoot);
    this.scene.add(this.lampFixtureRoot);
    this.scene.add(this.lightingRoot);
    this.scene.add(this.tableRoot);
    this.scene.add(this.ballsRoot);
    this.scene.add(this.pocketMarkersRoot);
    this.scene.add(this.targetRingsRoot);
    this.scene.add(this.cueStick.group);
    // Ball-in-hand placement ring
    const ringGeom = new THREE.RingGeometry(0.036, 0.046, 36);
    ringGeom.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x4de096,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });
    this.ballInHandRing = new THREE.Mesh(ringGeom, ringMat);
    this.ballInHandRing.position.y = 0.002;
    this.ballInHandRing.visible = false;
    this.scene.add(this.ballInHandRing);

    // 3D Practice / Drill Position Target Zone (translucent emerald landing pad + pulsing border ring)
    const zoneDiscGeom = new THREE.CircleGeometry(1, 48);
    zoneDiscGeom.rotateX(-Math.PI / 2);
    const zoneDiscMat = new THREE.MeshBasicMaterial({
      color: 0x39d98a,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.practiceZoneDisc = new THREE.Mesh(zoneDiscGeom, zoneDiscMat);
    this.practiceZoneGroup.add(this.practiceZoneDisc);

    const zoneRingGeom = new THREE.RingGeometry(0.92, 1.0, 48);
    zoneRingGeom.rotateX(-Math.PI / 2);
    const zoneRingMat = new THREE.MeshBasicMaterial({
      color: 0x6bffb8,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.practiceZoneRing = new THREE.Mesh(zoneRingGeom, zoneRingMat);
    this.practiceZoneRing.position.y = 0.0005;
    this.practiceZoneGroup.add(this.practiceZoneRing);
    this.practiceZoneGroup.visible = false;
    this.scene.add(this.practiceZoneGroup);

    this.buildVenueRoom(this.currentVenueId);
  }

  private createContactShadowTexture(): THREE.CanvasTexture {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const c = size * 0.5;
    // Silky 2-tier billiard contact shadow: tight dark touch core + wide soft 3-lamp penumbra halo
    const g = ctx.createRadialGradient(c, c, 2, c, c, c);
    g.addColorStop(0.0, 'rgba(2, 10, 6, 0.72)');
    g.addColorStop(0.24, 'rgba(2, 10, 6, 0.52)');
    g.addColorStop(0.52, 'rgba(2, 10, 6, 0.22)');
    g.addColorStop(0.78, 'rgba(2, 10, 6, 0.06)');
    g.addColorStop(1.0, 'rgba(2, 10, 6, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }

  private createPocketWellTexture(): THREE.CanvasTexture {
    const wellCanvas = document.createElement('canvas');
    wellCanvas.width = 16;
    wellCanvas.height = 128;
    const wCtx = wellCanvas.getContext('2d')!;
    const wGrad = wCtx.createLinearGradient(0, 0, 0, 128);
    wGrad.addColorStop(0.0, '#2a1d16');
    wGrad.addColorStop(0.26, '#150f0c');
    wGrad.addColorStop(0.62, '#0a0706');
    wGrad.addColorStop(1.0, '#040303');
    wCtx.fillStyle = wGrad;
    wCtx.fillRect(0, 0, 16, 128);
    const wellTex = new THREE.CanvasTexture(wellCanvas);
    wellTex.colorSpace = THREE.SRGBColorSpace;
    return wellTex;
  }

  private getVenueTexture(key: string, factory: () => THREE.CanvasTexture): THREE.CanvasTexture {
    let tex = this.venueTextures.get(key);
    if (!tex) {
      tex = factory();
      this.venueTextures.set(key, tex);
    }
    return tex;
  }

  private getVenueTextureSet(key: string, factory: () => SurfaceTextureSet): SurfaceTextureSet {
    let set = this.venueTextureSets.get(key);
    if (!set) {
      set = factory();
      this.venueTextureSets.set(key, set);
    }
    return set;
  }
  private getFallbackVenueEnv(venueId: VenueId): THREE.WebGLRenderTarget {
    let rt = this.fallbackVenueEnvs.get(venueId);
    if (!rt) {
      rt = createVenueEnvironment(this.renderer, venueId);
      this.fallbackVenueEnvs.set(venueId, rt);
    }
    return rt;
  }

  /**
   * Captures a true 128x128 3D room CubeCamera -> PMREM reflection probe at table center
   * cached by `${venueId}:${feltTheme}` using the single persistent PMREMGenerator.
   */
  private bakeOrGetSceneProbe(venueId: VenueId, feltTheme: FeltTheme): THREE.Texture {
    const key = `${venueId}:${feltTheme}`;
    const cached = this.sceneEnvCache.get(key);
    if (cached) return cached.texture;

    const prevBallsVis = this.ballsRoot.visible;
    const prevCueVis = this.cueStick.group.visible;
    const prevMistVis = this.cueStick.chalkMistMesh.visible;
    const prevDustVis = this.dustMotesMesh.visible;
    const prevLampVis = this.lampFixtureRoot.visible;
    const prevShadowAuto = this.renderer.shadowMap.autoUpdate;

    this.ballsRoot.visible = false;
    this.cueStick.group.visible = false;
    this.cueStick.chalkMistMesh.visible = false;
    this.dustMotesMesh.visible = false;
    this.lampFixtureRoot.visible = true;
    this.setLampFixtureOpacity(1.0);
    for (const c of this.volumetricCones) c.uniforms.uOpacity.value = 0;

    // Seed fallback environment during the capture so walls/metals have ambient sky fill
    this.scene.environment = this.getFallbackVenueEnv(venueId).texture;
    this.renderer.shadowMap.autoUpdate = false;

    const cubeRT = new THREE.WebGLCubeRenderTarget(128, {
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
    });
    const cubeCam = new THREE.CubeCamera(0.08, 32, cubeRT);
    cubeCam.position.set(0, 0.065, 0);
    cubeCam.update(this.renderer, this.scene);

    const pmremRT = this.sharedPmrem.fromCubemap(cubeRT.texture);
    cubeRT.dispose();

    this.ballsRoot.visible = prevBallsVis;
    this.cueStick.group.visible = prevCueVis;
    this.cueStick.chalkMistMesh.visible = prevMistVis;
    this.dustMotesMesh.visible = prevDustVis && this.roomPresenceEnabled;
    this.lampFixtureRoot.visible = prevLampVis;
    for (const c of this.volumetricCones) {
      c.uniforms.uOpacity.value = this.roomPresenceEnabled ? 0.095 : 0;
    }
    this.renderer.shadowMap.autoUpdate = prevShadowAuto;

    this.sceneEnvCache.set(key, pmremRT);
    return pmremRT.texture;
  }

  private createVolumetricConeMesh(
    topR: number,
    bottomR: number,
    height: number,
    colorHex: number
  ): THREE.Mesh {
    const geom = new THREE.CylinderGeometry(topR, bottomR, height, 28, 1, true);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uColor: { value: new THREE.Color(colorHex) },
        uOpacity: { value: this.roomPresenceEnabled ? 0.095 : 0 },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        void main() {
          vec3 V = normalize(cameraPosition - vWorldPos);
          float camDist = length(cameraPosition - vWorldPos);
          float fresnel = pow(abs(dot(normalize(vWorldNormal), V)), 1.85);
          float vertFade = pow(vUv.y, 1.35) * smoothstep(0.0, 0.16, 1.0 - vUv.y);
          float nearFade = smoothstep(0.42, 1.28, camDist);
          float alpha = uOpacity * fresnel * vertFade * nearFade;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
    });
    this.volumetricCones.push(mat);
    const mesh = new THREE.Mesh(geom, mat);
    mesh.renderOrder = 4;
    return mesh;
  }

  /**
   * 128 single-draw-call GPU shader dust motes drifting lazily through the overhead spotlight cone.
   */
  private createDustMotesField(): THREE.InstancedMesh {
    const count = 128;
    const geom = new THREE.PlaneGeometry(0.0085, 0.0085);
    const seeds = new Float32Array(count * 4);
    let s = 44119;
    const rand = (): number => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    for (let i = 0; i < count; i++) {
      seeds[i * 4] = (rand() * 2 - 1) * 1.45;
      seeds[i * 4 + 1] = 0.08 + rand() * 1.48;
      seeds[i * 4 + 2] = (rand() * 2 - 1) * 0.78;
      seeds[i * 4 + 3] = rand() * Math.PI * 2;
    }
    geom.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: this.dustMoteUniforms,
      vertexShader: `
        attribute vec4 aSeed;
        uniform float uTime;
        varying vec2 vUv;
        varying float vMask;
        void main() {
          vUv = uv;
          float ph = aSeed.w;
          float y = 0.08 + mod(aSeed.y - 0.08 + uTime * 0.018 + ph * 0.1, 1.48);
          float x = aSeed.x + sin(uTime * 0.31 + ph) * 0.055;
          float z = aSeed.z + cos(uTime * 0.27 + ph * 1.3) * 0.045;
          // Mask strictly inside overhead lamp cone + fade near bed and lamp hood
          float coneRx = mix(1.45, 0.92, clamp((y - 0.08) / 1.48, 0.0, 1.0));
          float coneRz = mix(0.82, 0.34, clamp((y - 0.08) / 1.48, 0.0, 1.0));
          float radial = length(vec2(x / coneRx, z / coneRz));
          float coneMask = 1.0 - smoothstep(0.72, 1.05, radial);
          float vertMask = smoothstep(0.08, 0.26, y) * (1.0 - smoothstep(1.28, 1.56, y));
          float twinkle = 0.65 + 0.35 * sin(uTime * 1.4 + ph * 3.1);
          vMask = coneMask * vertMask * twinkle;

          vec4 mvCenter = viewMatrix * vec4(x, y, z, 1.0);
          float distFade = smoothstep(0.35, 0.95, -mvCenter.z);
          vMask *= distFade;
          mvCenter.xy += position.xy;
          gl_Position = projectionMatrix * mvCenter;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;
        varying float vMask;
        void main() {
          float d = length(vUv - 0.5) * 2.0;
          float soft = pow(max(0.0, 1.0 - d), 2.2);
          float a = soft * vMask * uOpacity;
          if (a < 0.003) discard;
          gl_FragColor = vec4(uColor, a);
        }
      `,
    });

    const inst = new THREE.InstancedMesh(geom, mat, count);
    const idMat = new THREE.Matrix4();
    for (let i = 0; i < count; i++) inst.setMatrixAt(i, idMat);
    inst.instanceMatrix.needsUpdate = true;
    inst.frustumCulled = false;
    return inst;
  }

  public setRoomPresenceEnabled(enabled: boolean): void {
    this.roomPresenceEnabled = enabled;
    this.dustMotesMesh.visible = enabled;
    for (const c of this.volumetricCones) {
      c.uniforms.uOpacity.value = enabled ? 0.095 : 0;
    }
  }

  public resetClothBurnish(): void {
    if (!this.feltTextures || !this.currentSpec) return;
    const canvas = this.feltTextures.bedPatinaMap.image as HTMLCanvasElement | undefined;
    if (!canvas || typeof canvas.getContext !== 'function') return;
    drawBaseTablePatina(canvas, this.currentSpec);
    this.feltTextures.bedPatinaMap.needsUpdate = true;
  }

  public stampShotBurnish(
    strikeOrigin: { x: number; z: number; chalkIntensity: number } | null,
    skidSegments: readonly BurnishSkidSegment[]
  ): void {
    if (!this.roomPresenceEnabled || !this.feltTextures || !this.currentSpec) return;
    stampClothBurnishMarks(this.feltTextures.bedPatinaMap, this.currentSpec, strikeOrigin, skidSegments);
  }

  public syncCrucibleScoreboard(state: BroadcastScoreboardState): void {
    if (this.currentVenueId !== 'crucible_arena') return;
    const sig = `${state.p0Name}|${state.p1Name}|${state.p0Score}|${state.p1Score}|${state.p0Frames}:${state.p1Frames}:${state.raceTo}:${state.activePlayer}:${state.currentBreak ?? 0}`;
    if (sig === this.lastScoreboardSig) return;
    this.lastScoreboardSig = sig;
    const tex = this.venueTextures.get('crucible_scoreboard_v2');
    if (!tex) return;
    const canvas = tex.image as HTMLCanvasElement | undefined;
    if (!canvas || typeof canvas.getContext !== 'function') return;
    drawScoreboardCanvas(canvas, state);
    tex.needsUpdate = true;
  }

  public getVenueId(): VenueId {
    return this.currentVenueId;
  }

  public setVenue(venueId: VenueId): void {
    if (venueId === this.currentVenueId) return;
    this.currentVenueId = venueId;
    this.lastScoreboardSig = '';
    this.buildVenueRoom(venueId);
    if (this.currentSpec) {
      this.rebuildTable(this.currentSpec, this.currentFeltTheme);
      this.resetClothBurnish();
    }
  }

  private buildThreeShadeLamp(
    lampBarY: number,
    ceilY: number,
    shadeHex: number,
    emissiveHex: number,
    metalHex: number
  ): void {
    const metalMat = new THREE.MeshStandardMaterial({
      color: metalHex,
      roughness: 0.24,
      metalness: 0.88,
    });
    const shadeMat = new THREE.MeshPhysicalMaterial({
      color: shadeHex,
      roughness: 0.18,
      metalness: 0.08,
      clearcoat: 0.8,
      emissive: emissiveHex,
      emissiveIntensity: 0.45,
      side: THREE.DoubleSide,
    });
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff3d4 });

    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 2.25, 16), metalMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.y = lampBarY;
    this.lampFixtureRoot.add(bar);

    for (const dx of [-0.75, 0.75]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, ceilY - lampBarY, 10), metalMat);
      rod.position.set(dx, (ceilY + lampBarY) * 0.5, 0);
      this.lampFixtureRoot.add(rod);
    }

    for (const sx of [-0.88, 0, 0.88]) {
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.19, 28, 1, true), shadeMat);
      shade.position.set(sx, lampBarY - 0.11, 0);
      this.lampFixtureRoot.add(shade);

      const trim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.009, 10, 28), metalMat);
      trim.rotation.x = Math.PI / 2;
      trim.position.set(sx, lampBarY - 0.205, 0);
      this.lampFixtureRoot.add(trim);

      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 14), bulbMat);
      bulb.position.set(sx, lampBarY - 0.15, 0);
      this.lampFixtureRoot.add(bulb);

      const coneH = Math.max(0.95, lampBarY - 0.24);
      const cone = this.createVolumetricConeMesh(0.22, 0.72, coneH, 0xffeacc);
      cone.position.set(sx, lampBarY - 0.21 - coneH * 0.5, 0);
      this.lampFixtureRoot.add(cone);
    }
  }

  private buildLinearLedLamp(lampY: number, ceilY: number, bodyHex: number, trimHex: number): void {
    const bodyMat = new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.32, metalness: 0.65 });
    const trimMat = new THREE.MeshStandardMaterial({ color: trimHex, roughness: 0.28, metalness: 0.75 });
    const faceMat = new THREE.MeshBasicMaterial({ color: 0xfffaf0 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.065, 0.22), bodyMat);
    body.position.y = lampY;
    this.lampFixtureRoot.add(body);

    const trim = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.018, 0.24), trimMat);
    trim.position.y = lampY + 0.028;
    this.lampFixtureRoot.add(trim);

    const diff = new THREE.Mesh(new THREE.PlaneGeometry(2.26, 0.17).rotateX(Math.PI / 2), faceMat);
    diff.position.y = lampY - 0.034;
    this.lampFixtureRoot.add(diff);

    for (const dx of [-0.95, 0.95]) {
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, ceilY - lampY, 8), trimMat);
      cable.position.set(dx, (ceilY + lampY) * 0.5, 0);
      this.lampFixtureRoot.add(cable);
    }

    const coneH = Math.max(1.05, lampY - 0.08);
    const cone = this.createVolumetricConeMesh(0.88, 1.48, coneH, 0xfff4e2);
    cone.position.set(0, lampY - 0.04 - coneH * 0.5, 0);
    this.lampFixtureRoot.add(cone);
  }

  private buildVenueRoom(venueId: VenueId): void {
    this.volumetricCones.length = 0;
    this.parlorClockMinuteHand = null;
    this.parlorClockSecondHand = null;
    this.parlorSconceMaterials = [];
    this.neonSignMaterials = [];
    this.skylineBeaconMats = [];
    this.shojiSwayMaterials = [];
    this.lastLampOpacity = 1;

    this.disposeGroup(this.roomRoot);
    this.disposeGroup(this.lampFixtureRoot);

    const venue = VENUES[venueId];
    this.scene.background = new THREE.Color(venue.bgHex);
    this.scene.fog = new THREE.FogExp2(venue.fogHex, venue.fogDensity);
    this.renderer.toneMappingExposure = venue.exposure;
    this.dustMoteUniforms.uColor.value.setHex(
      venueId === 'crucible_arena' ? 0xdcecff : venueId === 'skyline_loft' ? 0xeaf2ff : 0xfff0d4
    );

    this.scene.environment = this.getFallbackVenueEnv(venueId).texture;
    const floorY = -0.82;

    if (venueId === 'walnut_parlor') {
      const roomW = 9.8;
      const roomD = 7.8;
      const ceilY = 2.75;
      const wallH = ceilY - floorY;

      const damaskTex = this.getVenueTexture('parlor_damask', () =>
        createArchitecturalWallTexture('parlor_damask')
      );
      const rugTex = this.getVenueTexture('rug_persian', () => createRugTexture('persian'));

      const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(roomW, roomD).rotateX(-Math.PI / 2),
        new THREE.MeshStandardMaterial({ map: this.floorTexture, roughness: 0.42, metalness: 0.06 })
      );
      floor.position.y = floorY;
      floor.receiveShadow = true;
      this.roomRoot.add(floor);

      // Ornate woven Persian parlor rug with soft fringe trim
      const rug = new THREE.Mesh(
        new THREE.PlaneGeometry(5.0, 3.2).rotateX(-Math.PI / 2),
        new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.92, metalness: 0.0 })
      );
      rug.position.y = floorY + 0.005;
      rug.receiveShadow = true;
      this.roomRoot.add(rug);

      const upperWallMat = new THREE.MeshStandardMaterial({
        map: damaskTex,
        roughness: 0.86,
        metalness: 0.04,
      });
      const wainscotMat = new THREE.MeshStandardMaterial({
        map: this.walnutTextures.map,
        roughnessMap: this.walnutTextures.roughnessMap,
        roughness: 0.44,
        metalness: 0.06,
        color: 0x865f46,
      });
      const darkWoodMat = new THREE.MeshStandardMaterial({
        map: this.walnutTextures.map,
        roughness: 0.52,
        color: 0x5c3c29,
      });

      const addWall = (w: number, x: number, z: number, rotY: number): void => {
        const g = new THREE.Group();
        g.position.set(x, 0, z);
        g.rotation.y = rotY;

        const upper = new THREE.Mesh(new THREE.PlaneGeometry(w, wallH), upperWallMat);
        upper.position.set(0, floorY + wallH * 0.5, 0);
        g.add(upper);

        const panelH = 1.22;
        const wainscot = new THREE.Mesh(new THREE.BoxGeometry(w, panelH, 0.05), wainscotMat);
        wainscot.position.set(0, floorY + panelH * 0.5, 0.01);
        g.add(wainscot);

        // Baseboard plinth, chair rail, and crown molding
        const baseboard = new THREE.Mesh(new THREE.BoxGeometry(w, 0.14, 0.075), darkWoodMat);
        baseboard.position.set(0, floorY + 0.07, 0.02);
        g.add(baseboard);
        const chairRail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.07, 0.1), wainscotMat);
        chairRail.position.set(0, floorY + panelH + 0.035, 0.025);
        g.add(chairRail);
        const crown = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, 0.12), darkWoodMat);
        crown.position.set(0, ceilY - 0.06, 0.04);
        g.add(crown);

        // Raised wainscoting stile-and-rail panel frames
        const panelStep = 1.1;
        for (let px = -w * 0.5 + 0.55; px <= w * 0.5 - 0.55; px += panelStep) {
          const frame = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.84, 0.022), darkWoodMat);
          frame.position.set(px, floorY + 0.64, 0.042);
          g.add(frame);
          const inset = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.7, 0.026), wainscotMat);
          inset.position.set(px, floorY + 0.64, 0.045);
          g.add(inset);
        }
        this.roomRoot.add(g);
      };

      addWall(roomW, 0, -roomD * 0.5, 0);
      addWall(roomW, 0, roomD * 0.5, Math.PI);
      addWall(roomD, -roomW * 0.5, 0, Math.PI / 2);
      addWall(roomD, roomW * 0.5, 0, -Math.PI / 2);

      // Coffered walnut ceiling with structural beams
      const ceil = new THREE.Mesh(
        new THREE.PlaneGeometry(roomW, roomD).rotateX(Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: 0x1a120d, roughness: 0.88 })
      );
      ceil.position.y = ceilY;
      this.roomRoot.add(ceil);
      for (const bx of [-3.2, 0, 3.2]) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, roomD), darkWoodMat);
        beam.position.set(bx, ceilY - 0.09, 0);
        this.roomRoot.add(beam);
      }
      for (const bz of [-2.4, 2.4]) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(roomW, 0.16, 0.2), darkWoodMat);
        beam.position.set(0, ceilY - 0.08, bz);
        this.roomRoot.add(beam);
      }

      // Wall-mounted cue rack on -Z with bottom ball shelf & brass clips
      const rackGroup = new THREE.Group();
      rackGroup.position.set(0, 0.58, -roomD * 0.5 + 0.09);
      rackGroup.add(new THREE.Mesh(new THREE.BoxGeometry(1.22, 1.52, 0.045), wainscotMat));
      const rackCrown = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.07, 0.1), darkWoodMat);
      rackCrown.position.set(0, 0.76, 0.03);
      rackGroup.add(rackCrown);
      const rackShelf = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.06, 0.14), darkWoodMat);
      rackShelf.position.set(0, -0.74, 0.05);
      rackGroup.add(rackShelf);
      const spareShaftMat = new THREE.MeshStandardMaterial({ color: 0xd9b884, roughness: 0.35 });
      const spareButtMat = new THREE.MeshStandardMaterial({ color: 0x261611, roughness: 0.28 });
      for (let i = -3; i <= 3; i++) {
        const cx = i * 0.15;
        const butt = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.014, 0.65, 10), spareButtMat);
        butt.position.set(cx, -0.34, 0.055);
        rackGroup.add(butt);
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.011, 0.74, 10), spareShaftMat);
        shaft.position.set(cx, 0.34, 0.055);
        rackGroup.add(shaft);
      }
      this.roomRoot.add(rackGroup);

      // Two leather club armchairs & walnut corner side tables in far corners
      const clubLeatherMat = new THREE.MeshPhysicalMaterial({
        color: 0x451714,
        roughness: 0.42,
        clearcoat: 0.25,
        clearcoatRoughness: 0.45,
      });
      const addClubChair = (x: number, z: number, ry: number): void => {
        const ch = new THREE.Group();
        ch.position.set(x, floorY, z);
        ch.rotation.y = ry;
        const seat = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.24, 0.72), clubLeatherMat);
        seat.position.set(0, 0.32, 0);
        ch.add(seat);
        const back = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.68, 0.18), clubLeatherMat);
        back.position.set(0, 0.62, -0.28);
        back.rotation.x = -0.14;
        ch.add(back);
        for (const sx of [-0.36, 0.36]) {
          const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.72), clubLeatherMat);
          arm.position.set(sx, 0.45, 0);
          ch.add(arm);
        }
        for (const lx of [-0.32, 0.32]) {
          for (const lz of [-0.28, 0.28]) {
            const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.018, 0.2, 8), darkWoodMat);
            leg.position.set(lx, 0.1, lz);
            ch.add(leg);
          }
        }
        this.roomRoot.add(ch);
      };
      addClubChair(-3.9, -2.95, Math.PI * 0.24);
      addClubChair(3.9, -2.95, -Math.PI * 0.24);

      // Small round walnut cocktail table next to left chair
      const cocktailTop = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.035, 20), wainscotMat);
      cocktailTop.position.set(-4.15, floorY + 0.56, -2.0);
      this.roomRoot.add(cocktailTop);
      const cocktailStem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.055, 0.55, 12), darkWoodMat);
      cocktailStem.position.set(-4.15, floorY + 0.275, -2.0);
      this.roomRoot.add(cocktailStem);

      // Three framed vintage billiard artworks with brass picture lamps
      const artTex0 = this.getVenueTexture('parlor_art_0', () => createParlorArtworkTexture(0));
      const artTex1 = this.getVenueTexture('parlor_art_1', () => createParlorArtworkTexture(1));
      const frameMat = new THREE.MeshStandardMaterial({ color: 0x3b2416, roughness: 0.38 });
      const sconceMetal = new THREE.MeshStandardMaterial({ color: 0xc59a47, roughness: 0.24, metalness: 0.9 });
      const addArt = (tex: THREE.CanvasTexture, x: number, y: number, z: number, ry: number): void => {
        const g = new THREE.Group();
        g.position.set(x, y, z);
        g.rotation.y = ry;
        g.add(new THREE.Mesh(new THREE.BoxGeometry(0.82, 1.0, 0.045), frameMat));
        const goldTrim = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.92, 0.048), sconceMetal);
        g.add(goldTrim);
        const canvasMesh = new THREE.Mesh(
          new THREE.PlaneGeometry(0.68, 0.86),
          new THREE.MeshStandardMaterial({ map: tex, roughness: 0.65 })
        );
        canvasMesh.position.z = 0.026;
        g.add(canvasMesh);
        const picLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.34, 10).rotateZ(Math.PI / 2), sconceMetal);
        picLamp.position.set(0, 0.56, 0.11);
        g.add(picLamp);
        this.roomRoot.add(g);
      };
      addArt(artTex0, roomW * 0.5 - 0.05, 1.15, -0.95, -Math.PI / 2);
      addArt(artTex1, -2.35, 1.15, -roomD * 0.5 + 0.05, 0);
      addArt(artTex0, 2.35, 1.15, -roomD * 0.5 + 0.05, 0);

      // Detailed brass wall sconces with frosted tulip shades
      const sconceShade = new THREE.MeshStandardMaterial({
        color: 0xfff0d2,
        emissive: 0xffc67d,
        emissiveIntensity: 0.95,
        roughness: 0.35,
      });
      for (const [sx, sz, ry] of [
        [-3.5, -roomD * 0.5 + 0.06, 0],
        [3.5, -roomD * 0.5 + 0.06, 0],
        [roomW * 0.5 - 0.06, 1.3, -Math.PI / 2],
        [-roomW * 0.5 + 0.06, -1.3, Math.PI / 2],
      ] as const) {
        const sc = new THREE.Group();
        sc.position.set(sx, 1.32, sz);
        sc.rotation.y = ry;
        const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.024, 14).rotateX(Math.PI / 2), sconceMetal);
        sc.add(plate);
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.14, 8).rotateX(Math.PI / 2), sconceMetal);
        arm.position.set(0, 0, 0.07);
        sc.add(arm);
        const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.048, 0.15, 16, 1, true), sconceShade);
        shade.position.set(0, 0.07, 0.13);
        sc.add(shade);
        this.roomRoot.add(sc);
      }
      this.parlorSconceMaterials.push(sconceShade);

      // Wall-mounted brass parlor regulator clock with live minute/second hands
      const clockGroup = new THREE.Group();
      clockGroup.position.set(-roomW * 0.5 + 0.06, 1.48, 1.35);
      clockGroup.rotation.y = Math.PI / 2;
      clockGroup.add(new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.045, 28).rotateX(Math.PI / 2), sconceMetal));
      const dial = new THREE.Mesh(
        new THREE.CircleGeometry(0.165, 28),
        new THREE.MeshStandardMaterial({ color: 0xf5ecd8, roughness: 0.55 })
      );
      dial.position.z = 0.025;
      clockGroup.add(dial);
      const handMat = new THREE.MeshBasicMaterial({ color: 0x1b1410 });
      const secMat = new THREE.MeshBasicMaterial({ color: 0xa8261e });
      const minPivot = new THREE.Group();
      minPivot.position.z = 0.028;
      const minHand = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.12, 0.003), handMat);
      minHand.position.y = 0.05;
      minPivot.add(minHand);
      clockGroup.add(minPivot);
      const secPivot = new THREE.Group();
      secPivot.position.z = 0.031;
      const secHand = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.135, 0.003), secMat);
      secHand.position.y = 0.055;
      secPivot.add(secHand);
      clockGroup.add(secPivot);
      this.parlorClockMinuteHand = minPivot;
      this.parlorClockSecondHand = secPivot;
      this.roomRoot.add(clockGroup);

      this.buildThreeShadeLamp(1.62, ceilY, 0x0e4f2d, 0x0a2e19, 0xc59a47);
    } else if (venueId === 'skyline_loft') {
      const roomW = 10.8;
      const roomD = 8.4;
      const ceilY = 3.15;
      const wallH = ceilY - floorY;
      const skylineTex = this.getVenueTexture('skyline_v2', createSkylineTexture);
      const concreteTex = this.getVenueTexture('board_concrete', () =>
        createArchitecturalWallTexture('board_concrete')
      );
      const rugTex = this.getVenueTexture('rug_loft', () => createRugTexture('modern_loft'));

      // Polished dark concrete/terrazzo floor catching subtle skyline reflections
      const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(roomW, roomD).rotateX(-Math.PI / 2),
        new THREE.MeshPhysicalMaterial({
          map: concreteTex,
          color: 0x7b8698,
          roughness: 0.24,
          metalness: 0.12,
          clearcoat: 0.35,
          clearcoatRoughness: 0.28,
        })
      );
      floor.position.y = floorY;
      floor.receiveShadow = true;
      this.roomRoot.add(floor);

      const rug = new THREE.Mesh(
        new THREE.PlaneGeometry(5.2, 3.3).rotateX(-Math.PI / 2),
        new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.94 })
      );
      rug.position.y = floorY + 0.005;
      rug.receiveShadow = true;
      this.roomRoot.add(rug);

      // L-shaped Panoramic Night City Skyline (-Z and +X) with deep setback for true window parallax
      const skyMat = new THREE.MeshBasicMaterial({ map: skylineTex });
      const farSky = new THREE.Mesh(new THREE.PlaneGeometry(roomW + 3.0, wallH + 1.0), skyMat);
      farSky.position.set(0, floorY + wallH * 0.5 + 0.15, -roomD * 0.5 - 1.2);
      this.roomRoot.add(farSky);

      const rightSky = new THREE.Mesh(new THREE.PlaneGeometry(roomD + 2.6, wallH + 1.0), skyMat);
      rightSky.position.set(roomW * 0.5 + 1.2, floorY + wallH * 0.5 + 0.15, 0);
      rightSky.rotation.y = -Math.PI / 2;
      this.roomRoot.add(rightSky);

      // Matte black architectural steel curtain wall mullions, transoms & window sill ledge
      const steelMat = new THREE.MeshStandardMaterial({ color: 0x12161c, roughness: 0.32, metalness: 0.88 });
      const glassMat = new THREE.MeshPhysicalMaterial({
        color: 0x8bb8f0,
        transparent: true,
        opacity: 0.08,
        roughness: 0.06,
        metalness: 0.08,
        reflectivity: 0.95,
      });
      const farGlass = new THREE.Mesh(new THREE.PlaneGeometry(roomW, wallH), glassMat);
      farGlass.position.set(0, floorY + wallH * 0.5, -roomD * 0.5 + 0.02);
      this.roomRoot.add(farGlass);
      const rightGlass = new THREE.Mesh(new THREE.PlaneGeometry(roomD, wallH), glassMat);
      rightGlass.position.set(roomW * 0.5 - 0.02, floorY + wallH * 0.5, 0);
      rightGlass.rotation.y = -Math.PI / 2;
      this.roomRoot.add(rightGlass);

      const sillFar = new THREE.Mesh(new THREE.BoxGeometry(roomW, 0.24, 0.22), steelMat);
      sillFar.position.set(0, floorY + 0.12, -roomD * 0.5 + 0.06);
      this.roomRoot.add(sillFar);
      const sillRight = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, roomD), steelMat);
      sillRight.position.set(roomW * 0.5 - 0.06, floorY + 0.12, 0);
      this.roomRoot.add(sillRight);

      for (let x = -roomW * 0.5; x <= roomW * 0.5; x += 1.35) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.07, wallH, 0.12), steelMat);
        m.position.set(x, floorY + wallH * 0.5, -roomD * 0.5 + 0.02);
        this.roomRoot.add(m);
      }
      for (const ty of [0.35, 1.95]) {
        const trans = new THREE.Mesh(new THREE.BoxGeometry(roomW, 0.055, 0.1), steelMat);
        trans.position.set(0, ty, -roomD * 0.5 + 0.02);
        this.roomRoot.add(trans);
        const transR = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.055, roomD), steelMat);
        transR.position.set(roomW * 0.5 - 0.02, ty, 0);
        this.roomRoot.add(transR);
      }
      for (let z = -roomD * 0.5; z <= roomD * 0.5; z += 1.4) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, wallH, 0.07), steelMat);
        m.position.set(roomW * 0.5 - 0.02, floorY + wallH * 0.5, z);
        this.roomRoot.add(m);
      }
      const cornerCol = new THREE.Mesh(new THREE.BoxGeometry(0.24, wallH, 0.24), steelMat);
      cornerCol.position.set(roomW * 0.5 - 0.08, floorY + wallH * 0.5, -roomD * 0.5 + 0.08);
      this.roomRoot.add(cornerCol);

      // Architectural board-formed concrete walls (+Z and -X)
      const wallMat = new THREE.MeshStandardMaterial({ map: concreteTex, roughness: 0.78, metalness: 0.04 });
      const backWall = new THREE.Mesh(new THREE.PlaneGeometry(roomW, wallH), wallMat);
      backWall.position.set(0, floorY + wallH * 0.5, roomD * 0.5);
      backWall.rotation.y = Math.PI;
      this.roomRoot.add(backWall);

      const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(roomD, wallH), wallMat);
      leftWall.position.set(-roomW * 0.5, floorY + wallH * 0.5, 0);
      leftWall.rotation.y = Math.PI / 2;
      this.roomRoot.add(leftWall);

      // Warm architectural recessed cove strip + cognac leather lounge sofa & standing globe lamp along -X
      const coveHousing = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 5.2), steelMat);
      coveHousing.position.set(-roomW * 0.5 + 0.08, 1.82, 0);
      this.roomRoot.add(coveHousing);
      const coveBar = new THREE.Mesh(
        new THREE.BoxGeometry(0.04, 0.035, 5.0),
        new THREE.MeshBasicMaterial({ color: 0xffd7a1 })
      );
      coveBar.position.set(-roomW * 0.5 + 0.14, 1.82, 0);
      this.roomRoot.add(coveBar);

      const sofaLeather = new THREE.MeshPhysicalMaterial({
        color: 0x6e3d24,
        roughness: 0.44,
        clearcoat: 0.22,
      });
      const sofaBase = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.28, 2.7), sofaLeather);
      sofaBase.position.set(-roomW * 0.5 + 0.62, floorY + 0.28, 0.2);
      this.roomRoot.add(sofaBase);
      const sofaBack = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.56, 2.7), sofaLeather);
      sofaBack.position.set(-roomW * 0.5 + 0.26, floorY + 0.58, 0.2);
      this.roomRoot.add(sofaBack);
      for (const az of [-1.05, 1.45]) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.44, 0.18), sofaLeather);
        arm.position.set(-roomW * 0.5 + 0.62, floorY + 0.44, az);
        this.roomRoot.add(arm);
      }
      const lampPost = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 1.65, 10), steelMat);
      lampPost.position.set(-roomW * 0.5 + 0.55, floorY + 0.825, -1.55);
      this.roomRoot.add(lampPost);
      const lampGlobe = new THREE.Mesh(
        new THREE.SphereGeometry(0.14, 18, 14),
        new THREE.MeshStandardMaterial({ color: 0xfff4df, emissive: 0xffcfa0, emissiveIntensity: 0.85, roughness: 0.25 })
      );
      lampGlobe.position.set(-roomW * 0.5 + 0.55, floorY + 1.68, -1.55);
      this.roomRoot.add(lampGlobe);

      const ceil = new THREE.Mesh(
        new THREE.PlaneGeometry(roomW, roomD).rotateX(Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: 0x10141c, roughness: 0.86 })
      );
      ceil.position.y = ceilY;
      this.roomRoot.add(ceil);
      const duct = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, roomW - 0.6, 16).rotateZ(Math.PI / 2), steelMat);
      duct.position.set(0, ceilY - 0.26, -roomD * 0.5 + 0.9);
      this.roomRoot.add(duct);

      // Asynchronous red rooftop aircraft-warning beacons outside panoramic windows
      for (const [bx, by, bz] of [
        [-2.8, 1.62, -roomD * 0.5 - 1.05],
        [1.95, 1.88, -roomD * 0.5 - 1.08],
        [roomW * 0.5 + 1.05, 1.72, -1.6],
      ] as const) {
        const bMat = new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.85 });
        const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.034, 10, 8), bMat);
        beacon.position.set(bx, by, bz);
        this.roomRoot.add(beacon);
        this.skylineBeaconMats.push(bMat);
      }

      this.buildLinearLedLamp(1.74, ceilY, 0x161a22, 0xdce4ee);
    } else if (venueId === 'crucible_arena') {
      const roomW = 14.5;
      const roomD = 12.0;
      const ceilY = 4.5;
      const scoreboardTex = this.getVenueTexture('crucible_scoreboard_v2', createScoreboardTexture);
      const bannerTex = this.getVenueTexture('crucible_banner', createSponsorBannerTexture);

      const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(roomW, roomD).rotateX(-Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: 0x0e1118, roughness: 0.94 })
      );
      floor.position.y = floorY;
      floor.receiveShadow = true;
      this.roomRoot.add(floor);

      // Carpeted TV broadcast stage deck with subtle gold perimeter trim
      const stageMat = new THREE.Mesh(
        new THREE.BoxGeometry(6.6, 0.03, 4.7),
        new THREE.MeshStandardMaterial({ color: 0x171c28, roughness: 0.9 })
      );
      stageMat.position.y = floorY + 0.015;
      stageMat.receiveShadow = true;
      this.roomRoot.add(stageMat);
      const stageTrim = new THREE.Mesh(
        new THREE.BoxGeometry(6.66, 0.016, 4.76),
        new THREE.MeshStandardMaterial({ color: 0xc9a14e, roughness: 0.35, metalness: 0.85 })
      );
      stageTrim.position.y = floorY + 0.012;
      this.roomRoot.add(stageTrim);

      // Perimeter sponsor barriers with textured tournament branding
      const barrierMat = new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.62 });
      const barrierCapMat = new THREE.MeshStandardMaterial({ color: 0x141822, roughness: 0.5, metalness: 0.4 });
      const trimGlowMat = new THREE.MeshBasicMaterial({ color: 0xe6be68 });
      const bx = 3.75;
      const bz = 2.8;
      const addBarrier = (len: number, x: number, z: number, ry: number): void => {
        const g = new THREE.Group();
        g.position.set(x, floorY, z);
        g.rotation.y = ry;
        const wall = new THREE.Mesh(new THREE.BoxGeometry(len, 0.92, 0.14), barrierMat);
        wall.position.y = 0.46;
        g.add(wall);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(len + 0.08, 0.05, 0.18), barrierCapMat);
        cap.position.y = 0.94;
        g.add(cap);
        const glow = new THREE.Mesh(new THREE.BoxGeometry(len - 0.12, 0.026, 0.155), trimGlowMat);
        glow.position.y = 0.86;
        g.add(glow);
        this.roomRoot.add(g);
      };
      addBarrier(bx * 2, 0, -bz, 0);
      addBarrier(bx * 2, 0, bz, 0);
      addBarrier(bz * 2, -bx, 0, Math.PI / 2);
      addBarrier(bz * 2, bx, 0, Math.PI / 2);

      // 3-sided tiered dark arena bowl with instanced crimson velvet theatre seats & glowing aisle steps
      const riserMat = new THREE.MeshStandardMaterial({ color: 0x111218, roughness: 0.92 });
      const seatBackMat = new THREE.MeshStandardMaterial({ color: 0x45141e, roughness: 0.82 });
      const stepGlowMat = new THREE.MeshBasicMaterial({ color: 0xd9a84e });
      const seatMatrices: THREE.Matrix4[] = [];
      const dummy = new THREE.Object3D();

      for (let row = 0; row < 6; row++) {
        const hStep = floorY + 0.56 + row * 0.46;
        const distZ = bz + 0.68 + row * 0.64;
        const riserFar = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.44, 0.62), riserMat);
        riserFar.position.set(0, hStep, -distZ);
        this.roomRoot.add(riserFar);
        for (const ax of [-0.55, 0.55]) {
          const marker = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.025, 0.04), stepGlowMat);
          marker.position.set(ax, hStep + 0.22, -distZ + 0.32);
          this.roomRoot.add(marker);
        }
        for (let sx = -4.8; sx <= 4.8; sx += 0.58) {
          if (Math.abs(sx) < 0.72) continue;
          dummy.position.set(sx, hStep + 0.42, -distZ - 0.04);
          dummy.rotation.set(0, 0, 0);
          dummy.updateMatrix();
          seatMatrices.push(dummy.matrix.clone());
        }

        const distX = bx + 0.68 + row * 0.64;
        for (const side of [-1, 1] as const) {
          const riserSide = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.44, 7.6), riserMat);
          riserSide.position.set(side * distX, hStep, 0);
          this.roomRoot.add(riserSide);
          for (let sz = -3.3; sz <= 3.3; sz += 0.58) {
            if (Math.abs(sz) < 0.65) continue;
            dummy.position.set(side * (distX + 0.04), hStep + 0.42, sz);
            dummy.rotation.set(0, side > 0 ? -Math.PI / 2 : Math.PI / 2, 0);
            dummy.updateMatrix();
            seatMatrices.push(dummy.matrix.clone());
          }
        }
      }

      const seatGeom = new THREE.BoxGeometry(0.46, 0.42, 0.22);
      const instSeats = new THREE.InstancedMesh(seatGeom, seatBackMat, seatMatrices.length);
      for (let i = 0; i < seatMatrices.length; i++) {
        instSeats.setMatrixAt(i, seatMatrices[i]);
      }
      instSeats.instanceMatrix.needsUpdate = true;
      this.roomRoot.add(instSeats);

      // Broadcast TV cameras on corner tripods with red ON-AIR tally LEDs
      const camBodyMat = new THREE.MeshStandardMaterial({ color: 0x181b20, roughness: 0.4, metalness: 0.7 });
      const tallyMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
      for (const [cx, cz, ry] of [
        [bx + 0.35, -bz - 0.35, -Math.PI * 0.75],
        [-bx - 0.35, -bz - 0.35, Math.PI * 0.75],
      ] as const) {
        const camG = new THREE.Group();
        camG.position.set(cx, floorY, cz);
        camG.rotation.y = ry;
        const tripod = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.24, 1.35, 6), camBodyMat);
        tripod.position.y = 0.675;
        camG.add(tripod);
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.42), camBodyMat);
        head.position.set(0, 1.44, 0);
        camG.add(head);
        const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.08, 0.22, 14).rotateX(Math.PI / 2), camBodyMat);
        lens.position.set(0, 1.44, 0.28);
        camG.add(lens);
        const tally = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), tallyMat);
        tally.position.set(0, 1.58, 0.14);
        camG.add(tally);
        this.roomRoot.add(camG);
      }

      // Dual 3D-framed LED broadcast scoreboards (-Z and +X)
      const boardMat = new THREE.MeshBasicMaterial({ map: scoreboardTex });
      const trussMat = new THREE.MeshStandardMaterial({ color: 0x1a1e26, roughness: 0.42, metalness: 0.82 });
      const addScoreboard = (bw: number, bh: number, x: number, y: number, z: number, ry: number): void => {
        const g = new THREE.Group();
        g.position.set(x, y, z);
        g.rotation.y = ry;
        g.add(new THREE.Mesh(new THREE.BoxGeometry(bw + 0.18, bh + 0.18, 0.16), trussMat));
        const screen = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), boardMat);
        screen.position.z = 0.085;
        g.add(screen);
        this.roomRoot.add(g);
      };
      addScoreboard(4.0, 1.25, 0, 2.38, -bz - 3.35, 0);
      addScoreboard(3.5, 1.1, bx + 3.35, 2.28, 0, -Math.PI / 2);

      // Overhead black box-truss broadcast lighting gantry with PAR cans & Fresnel volumetric cone
      const panelMat = new THREE.MeshBasicMaterial({ color: 0xf7fbff });
      const gantryY = 2.42;
      for (const gz of [-0.62, 0.62]) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.14, 0.14), trussMat);
        beam.position.set(0, gantryY, gz);
        this.lampFixtureRoot.add(beam);
        for (const px of [-1.45, -0.5, 0.5, 1.45]) {
          const par = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 0.16, 12), trussMat);
          par.position.set(px, gantryY - 0.12, gz);
          par.rotation.x = gz > 0 ? -0.35 : 0.35;
          this.lampFixtureRoot.add(par);
        }
      }
      for (const gx of [-1.85, 0, 1.85]) {
        const cross = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 1.38), trussMat);
        cross.position.set(gx, gantryY, 0);
        this.lampFixtureRoot.add(cross);
        const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, ceilY - gantryY, 8), trussMat);
        wire.position.set(gx, (ceilY + gantryY) * 0.5, 0);
        this.lampFixtureRoot.add(wire);
      }
      const ledBox = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.08, 0.82), trussMat);
      ledBox.position.set(0, gantryY - 0.08, 0);
      this.lampFixtureRoot.add(ledBox);
      const ledFace = new THREE.Mesh(new THREE.PlaneGeometry(2.48, 0.68).rotateX(Math.PI / 2), panelMat);
      ledFace.position.set(0, gantryY - 0.125, 0);
      this.lampFixtureRoot.add(ledFace);
      const beamCone = this.createVolumetricConeMesh(0.95, 1.88, 2.05, 0xdcecff);
      beamCone.position.set(0, gantryY - 1.16, 0);
      this.lampFixtureRoot.add(beamCone);
    } else if (venueId === 'brick_pool_hall') {
      const roomW = 11.2;
      const roomD = 8.6;
      const ceilY = 3.4;
      const wallH = ceilY - floorY;
      const brickSet = this.getVenueTextureSet('brick_pbr', createBrickTextures);
      const neonMainTex = this.getVenueTexture('neon_main_v2', () =>
        createNeonSignTexture('8-BALL CLUB', 'OPEN LATE · EST. 1984', '#ff7448', '#44e5ff')
      );
      const neonSideTex = this.getVenueTexture('neon_side_v2', () =>
        createNeonSignTexture('BILLIARDS', 'COLD DRINKS & TABLES', '#ffc552', '#ff5768')
      );
      const chalkTex = this.getVenueTexture('pub_chalkboard', createChalkboardTexture);
      const dartTex = this.getVenueTexture('pub_dartboard', createDartboardTexture);

      const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(roomW, roomD).rotateX(-Math.PI / 2),
        new THREE.MeshStandardMaterial({ map: this.floorTexture, color: 0x9b806a, roughness: 0.56 })
      );
      floor.position.y = floorY;
      floor.receiveShadow = true;
      this.roomRoot.add(floor);

      // Normal-mapped & roughness-mapped weathered red brick walls + dark timber dado rail
      const brickMat = new THREE.MeshStandardMaterial({
        map: brickSet.map,
        normalMap: brickSet.normalMap,
        normalScale: new THREE.Vector2(1.15, 1.15),
        roughnessMap: brickSet.roughnessMap,
        roughness: 0.94,
        metalness: 0.02,
      });
      const beamMat = new THREE.MeshStandardMaterial({
        map: this.walnutTextures.map,
        color: 0x5c3c28,
        roughness: 0.74,
      });
      const ironMat = new THREE.MeshStandardMaterial({ color: 0x1c1e22, roughness: 0.42, metalness: 0.85 });
      const addBrickWall = (w: number, x: number, z: number, ry: number): void => {
        const g = new THREE.Group();
        g.position.set(x, 0, z);
        g.rotation.y = ry;
        const wall = new THREE.Mesh(new THREE.PlaneGeometry(w, wallH), brickMat);
        wall.position.y = floorY + wallH * 0.5;
        g.add(wall);
        const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.16, 0.06), beamMat);
        base.position.set(0, floorY + 0.08, 0.02);
        g.add(base);
        const dado = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, 0.07), beamMat);
        dado.position.set(0, floorY + 1.08, 0.02);
        g.add(dado);
        this.roomRoot.add(g);
      };
      addBrickWall(roomW, 0, -roomD * 0.5, 0);
      addBrickWall(roomW, 0, roomD * 0.5, Math.PI);
      addBrickWall(roomD, -roomW * 0.5, 0, Math.PI / 2);
      addBrickWall(roomD, roomW * 0.5, 0, -Math.PI / 2);

      // Heavy exposed timber roof rafters & black steel brackets
      const ceil = new THREE.Mesh(
        new THREE.PlaneGeometry(roomW, roomD).rotateX(Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: 0x18100c, roughness: 0.92 })
      );
      ceil.position.y = ceilY;
      this.roomRoot.add(ceil);
      for (let bx = -4.5; bx <= 4.5; bx += 2.25) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.3, roomD), beamMat);
        beam.position.set(bx, ceilY - 0.15, 0);
        this.roomRoot.add(beam);
        const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 0.22), ironMat);
        bracket.position.set(bx, ceilY - 0.15, 0);
        this.roomRoot.add(bracket);
      }

      // 3D-boxed neon signs with dark metal backing frames & subtle transformer ballast hum
      const addNeonSign = (tex: THREE.CanvasTexture, sw: number, sh: number, x: number, y: number, z: number, ry: number): void => {
        const g = new THREE.Group();
        g.position.set(x, y, z);
        g.rotation.y = ry;
        g.add(new THREE.Mesh(new THREE.BoxGeometry(sw + 0.08, sh + 0.08, 0.07), ironMat));
        const faceMat = new THREE.MeshBasicMaterial({ map: tex });
        const face = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), faceMat);
        face.position.z = 0.04;
        g.add(face);
        this.neonSignMaterials.push(faceMat);
        this.roomRoot.add(g);
      };
      addNeonSign(neonMainTex, 2.2, 0.82, 1.35, 1.24, -roomD * 0.5 + 0.06, 0);
      addNeonSign(neonSideTex, 2.0, 0.76, roomW * 0.5 - 0.06, 1.24, -0.45, -Math.PI / 2);

      // Framed pub chalkboard + classic bristle dartboard on -Z & +X walls
      const cbG = new THREE.Group();
      cbG.position.set(-2.45, 1.05, -roomD * 0.5 + 0.06);
      cbG.add(new THREE.Mesh(new THREE.BoxGeometry(1.42, 1.08, 0.05), beamMat));
      const cbFace = new THREE.Mesh(
        new THREE.PlaneGeometry(1.3, 0.96),
        new THREE.MeshStandardMaterial({ map: chalkTex, roughness: 0.92 })
      );
      cbFace.position.z = 0.028;
      cbG.add(cbFace);
      this.roomRoot.add(cbG);

      const dartCab = new THREE.Group();
      dartCab.position.set(roomW * 0.5 - 0.07, 1.02, 2.0);
      dartCab.rotation.y = -Math.PI / 2;
      dartCab.add(new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.78, 0.08), beamMat));
      const dartDisc = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.24, 0.04, 28).rotateX(Math.PI / 2),
        new THREE.MeshStandardMaterial({ map: dartTex, roughness: 0.85 })
      );
      dartDisc.position.z = 0.05;
      dartCab.add(dartDisc);
      this.roomRoot.add(dartCab);

      // Full pub bar along -X with brass footrail, 4 swivel leather bar stools & illuminated bottle shelves
      const barMat = new THREE.MeshStandardMaterial({
        map: this.walnutTextures.map,
        roughness: 0.48,
        color: 0x7c5036,
      });
      const brassRailMat = new THREE.MeshStandardMaterial({ color: 0xc29546, roughness: 0.26, metalness: 0.88 });
      const barX = -roomW * 0.5 + 0.65;
      const barBase = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.06, 4.4), barMat);
      barBase.position.set(barX, floorY + 0.53, 0);
      this.roomRoot.add(barBase);
      const barTop = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.075, 4.6), barMat);
      barTop.position.set(barX + 0.06, floorY + 1.08, 0);
      this.roomRoot.add(barTop);
      const footRail = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 4.3, 12).rotateX(Math.PI / 2), brassRailMat);
      footRail.position.set(barX + 0.48, floorY + 0.2, 0);
      this.roomRoot.add(footRail);

      const stoolSeatMat = new THREE.MeshStandardMaterial({ color: 0x4c1916, roughness: 0.45 });
      for (const sz of [-1.45, -0.48, 0.48, 1.45]) {
        const st = new THREE.Group();
        st.position.set(barX + 0.82, floorY, sz);
        st.add(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.03, 14), ironMat));
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.72, 10), ironMat);
        pole.position.y = 0.36;
        st.add(pole);
        const cushion = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.16, 0.09, 16), stoolSeatMat);
        cushion.position.y = 0.74;
        st.add(cushion);
        this.roomRoot.add(st);
      }

      const bottleColors = [0xb86622, 0x267542, 0x8f2222, 0xd49a38, 0x24557a];
      const bottleMats = bottleColors.map(
        (col) => new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.14, metalness: 0.05, clearcoat: 0.9 })
      );
      const bottleGeom = new THREE.CylinderGeometry(0.026, 0.038, 0.24, 10);
      for (const sy of [floorY + 1.32, floorY + 1.72]) {
        const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 3.6), beamMat);
        shelf.position.set(-roomW * 0.5 + 0.14, sy, 0);
        this.roomRoot.add(shelf);
        const strip = new THREE.Mesh(
          new THREE.BoxGeometry(0.02, 0.015, 3.4),
          new THREE.MeshBasicMaterial({ color: 0xffc878 })
        );
        strip.position.set(-roomW * 0.5 + 0.24, sy - 0.025, 0);
        this.roomRoot.add(strip);
        for (let bi = 0; bi < 14; bi++) {
          const bz = -1.55 + bi * 0.24;
          const b = new THREE.Mesh(bottleGeom, bottleMats[bi % bottleMats.length]);
          b.position.set(-roomW * 0.5 + 0.16, sy + 0.14, bz);
          this.roomRoot.add(b);
        }
      }

      this.buildThreeShadeLamp(1.66, ceilY, 0x26282e, 0x3b2214, 0xb87344);
    } else {
      // timber_studio: Modern Japanese Timber Studio
      const roomW = 10.2;
      const roomD = 8.0;
      const ceilY = 2.95;
      const wallH = ceilY - floorY;
      const shojiTex = this.getVenueTexture('shoji_v2', createShojiTexture);
      const plasterTex = this.getVenueTexture('washi_plaster', () =>
        createArchitecturalWallTexture('washi_plaster')
      );
      const tatamiTex = this.getVenueTexture('rug_tatami', () => createRugTexture('tatami'));
      const scrollTex = this.getVenueTexture('sumi_scroll', createSumiScrollTexture);

      const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(roomW, roomD).rotateX(-Math.PI / 2),
        new THREE.MeshStandardMaterial({ map: this.floorTexture, color: 0xe6cda6, roughness: 0.52 })
      );
      floor.position.y = floorY;
      floor.receiveShadow = true;
      this.roomRoot.add(floor);

      // Woven igusa-rush tatami mat grid with indigo heri borders
      const tatami = new THREE.Mesh(
        new THREE.PlaneGeometry(5.4, 3.5).rotateX(-Math.PI / 2),
        new THREE.MeshStandardMaterial({ map: tatamiTex, roughness: 0.92 })
      );
      tatami.position.y = floorY + 0.006;
      tatami.receiveShadow = true;
      this.roomRoot.add(tatami);

      const plasterMat = new THREE.MeshStandardMaterial({ map: plasterTex, roughness: 0.92 });
      const cedarMat = new THREE.MeshStandardMaterial({
        map: this.walnutTextures.map,
        color: 0xd9b282,
        roughness: 0.58,
      });
      const darkCedarMat = new THREE.MeshStandardMaterial({
        map: this.walnutTextures.map,
        color: 0x8f6b47,
        roughness: 0.62,
      });

      const addPlasterWall = (w: number, x: number, z: number, ry: number): void => {
        const g = new THREE.Group();
        g.position.set(x, 0, z);
        g.rotation.y = ry;
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, wallH), plasterMat);
        m.position.y = floorY + wallH * 0.5;
        g.add(m);
        const sill = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, 0.05), darkCedarMat);
        sill.position.set(0, floorY + 0.05, 0.02);
        g.add(sill);
        const nageshi = new THREE.Mesh(new THREE.BoxGeometry(w, 0.09, 0.06), cedarMat);
        nageshi.position.set(0, ceilY - 0.32, 0.025);
        g.add(nageshi);
        this.roomRoot.add(g);
      };
      addPlasterWall(roomW, 0, -roomD * 0.5, 0);
      addPlasterWall(roomW, 0, roomD * 0.5, Math.PI);
      addPlasterWall(roomD, -roomW * 0.5, 0, Math.PI / 2);
      addPlasterWall(roomD, roomW * 0.5, 0, -Math.PI / 2);

      // True 3D framed Shoji screens with backlit bamboo-shadow washi paper & real 3D cedar kumiko lattice
      shojiTex.wrapS = THREE.MirroredRepeatWrapping;
      shojiTex.wrapT = THREE.ClampToEdgeWrapping;
      const shojiMat = new THREE.MeshStandardMaterial({
        map: shojiTex,
        emissive: new THREE.Color(0xf3e7cf),
        emissiveMap: shojiTex,
        emissiveIntensity: 0.62,
        roughness: 0.96,
      });
      this.shojiSwayMaterials.push(shojiMat);
      const buildShojiScreen = (sw: number, sh: number, cols: number, rows: number, x: number, y: number, z: number, ry: number): void => {
        const g = new THREE.Group();
        g.position.set(x, y, z);
        g.rotation.y = ry;
        const paper = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), shojiMat);
        g.add(paper);
        for (const fy of [-sh * 0.5, sh * 0.5]) {
          const bar = new THREE.Mesh(new THREE.BoxGeometry(sw + 0.08, 0.07, 0.055), darkCedarMat);
          bar.position.set(0, fy, 0.02);
          g.add(bar);
        }
        for (const fx of [-sw * 0.5, sw * 0.5]) {
          const stile = new THREE.Mesh(new THREE.BoxGeometry(0.07, sh + 0.08, 0.055), darkCedarMat);
          stile.position.set(fx, 0, 0.02);
          g.add(stile);
        }
        for (let c = 1; c < cols; c++) {
          const mx = -sw * 0.5 + (sw * c) / cols;
          const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.024, sh, 0.028), cedarMat);
          mullion.position.set(mx, 0, 0.015);
          g.add(mullion);
        }
        for (let r = 1; r < rows; r++) {
          const my = -sh * 0.5 + (sh * r) / rows;
          const transom = new THREE.Mesh(new THREE.BoxGeometry(sw, 0.022, 0.028), cedarMat);
          transom.position.set(0, my, 0.015);
          g.add(transom);
        }
        this.roomRoot.add(g);
      };
      buildShojiScreen(5.6, 2.42, 8, 5, 0, floorY + 1.46, -roomD * 0.5 + 0.06, 0);
      buildShojiScreen(4.4, 2.42, 6, 5, roomW * 0.5 - 0.06, floorY + 1.46, 0, -Math.PI / 2);

      for (let x = -4.8; x <= 4.8; x += 0.18) {
        if (Math.abs(x) < 2.95) continue;
        const slat = new THREE.Mesh(new THREE.BoxGeometry(0.055, wallH, 0.075), cedarMat);
        slat.position.set(x, floorY + wallH * 0.5, -roomD * 0.5 + 0.06);
        this.roomRoot.add(slat);
      }
      for (let z = -3.6; z <= 3.6; z += 0.22) {
        const slatL = new THREE.Mesh(new THREE.BoxGeometry(0.075, wallH, 0.055), cedarMat);
        slatL.position.set(-roomW * 0.5 + 0.06, floorY + wallH * 0.5, z);
        this.roomRoot.add(slatL);
        if (Math.abs(z) < 2.35) continue;
        const slatR = new THREE.Mesh(new THREE.BoxGeometry(0.075, wallH, 0.055), cedarMat);
        slatR.position.set(roomW * 0.5 - 0.06, floorY + wallH * 0.5, z);
        this.roomRoot.add(slatR);
      }

      // Tokonoma alcove props: hinoki bench, zabuton cushions, ceramic ikebana vessel, sumi-e scroll & Akari floor lantern
      const benchTop = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.07, 0.5), cedarMat);
      benchTop.position.set(-3.75, floorY + 0.42, -roomD * 0.5 + 0.58);
      this.roomRoot.add(benchTop);
      for (const lx of [-0.72, 0.72]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.39, 0.44), darkCedarMat);
        leg.position.set(-3.75 + lx, floorY + 0.195, -roomD * 0.5 + 0.58);
        this.roomRoot.add(leg);
      }
      const cushionMat = new THREE.MeshStandardMaterial({ color: 0x3b4840, roughness: 0.92 });
      for (const cx of [-3.35, -3.95]) {
        const zbu = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.055, 0.42), cushionMat);
        zbu.position.set(cx, floorY + 0.48, -roomD * 0.5 + 0.58);
        this.roomRoot.add(zbu);
      }

      const vase = new THREE.Mesh(
        new THREE.LatheGeometry(
          [
            new THREE.Vector2(0.05, 0),
            new THREE.Vector2(0.1, 0.09),
            new THREE.Vector2(0.085, 0.2),
            new THREE.Vector2(0.045, 0.28),
            new THREE.Vector2(0.052, 0.31),
          ],
          18
        ),
        new THREE.MeshStandardMaterial({ color: 0x36332f, roughness: 0.76 })
      );
      vase.position.set(-4.35, floorY + 0.455, -roomD * 0.5 + 0.55);
      this.roomRoot.add(vase);
      const branchMat = new THREE.MeshStandardMaterial({ color: 0x261d17, roughness: 0.85 });
      for (const [rz, rx, len] of [
        [-0.28, 0.14, 0.52],
        [0.34, -0.1, 0.44],
      ] as const) {
        const br = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.011, len, 6), branchMat);
        br.position.set(-4.35 + rz * -0.18, floorY + 0.72 + len * 0.35, -roomD * 0.5 + 0.55);
        br.rotation.set(rx, 0, rz);
        this.roomRoot.add(br);
      }

      const scrollG = new THREE.Group();
      scrollG.position.set(-roomW * 0.5 + 0.11, 1.08, -1.65);
      scrollG.rotation.y = Math.PI / 2;
      scrollG.add(
        new THREE.Mesh(
          new THREE.PlaneGeometry(0.56, 1.18),
          new THREE.MeshStandardMaterial({ map: scrollTex, roughness: 0.9 })
        )
      );
      for (const ry of [-0.6, 0.6]) {
        const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.62, 10).rotateZ(Math.PI / 2), darkCedarMat);
        roller.position.y = ry;
        scrollG.add(roller);
      }
      this.roomRoot.add(scrollG);

      const akariMat = new THREE.MeshStandardMaterial({
        color: 0xfff3dc,
        emissive: 0xffd79e,
        emissiveIntensity: 0.85,
        roughness: 0.85,
      });
      const lanternBody = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.16, 0.58, 18), akariMat);
      lanternBody.position.set(3.85, floorY + 0.42, -roomD * 0.5 + 0.62);
      this.roomRoot.add(lanternBody);
      const lanternBase = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.13, 14), darkCedarMat);
      lanternBase.position.set(3.85, floorY + 0.065, -roomD * 0.5 + 0.62);
      this.roomRoot.add(lanternBase);

      const ceil = new THREE.Mesh(
        new THREE.PlaneGeometry(roomW, roomD).rotateX(Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: 0x6f5f4d, roughness: 0.88 })
      );
      ceil.position.y = ceilY;
      this.roomRoot.add(ceil);
      for (let rx = -4.4; rx <= 4.4; rx += 1.1) {
        const rafter = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.14, roomD), cedarMat);
        rafter.position.set(rx, ceilY - 0.07, 0);
        this.roomRoot.add(rafter);
      }

      this.buildLinearLedLamp(1.78, ceilY, 0x2a2520, 0xc8a477);
    }
  }

  private disposeLighting(): void {
    while (this.lightingRoot.children.length > 0) {
      const child = this.lightingRoot.children[0];
      this.lightingRoot.remove(child);
      if (child instanceof THREE.Light && child.shadow?.map) {
        child.shadow.map.dispose();
        child.shadow.map = null;
      }
      if ('dispose' in child && typeof (child as { dispose?: () => void }).dispose === 'function') {
        (child as { dispose: () => void }).dispose();
      }
    }
  }

  private rebuildLighting(spec: TableSpec, feltTheme: FeltTheme): void {
    this.disposeLighting();
    this.neonAccentLights = [];
    const venue = VENUES[this.currentVenueId];

    const groundBounceHex =
      feltTheme === 'championship_blue'
        ? 0x163147
        : feltTheme === 'burgundy'
          ? 0x3b161e
          : 0x183c27;
    const hemi = new THREE.HemisphereLight(venue.hemiSky, groundBounceHex, venue.hemiIntensity);
    this.lightingRoot.add(hemi);

    const keyLight = new THREE.DirectionalLight(venue.keyColor, venue.keyIntensity);
    keyLight.position.set(0.0, 2.55, 0.06);
    keyLight.target.position.set(0, 0, 0);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.bias = -0.00018;
    keyLight.shadow.normalBias = 0.016;
    keyLight.shadow.radius = 5.5;

    const padX = spec.halfL + CUSHION_THICK + WOOD_BORDER + 0.22;
    const padZ = spec.halfW + CUSHION_THICK + WOOD_BORDER + 0.22;
    keyLight.shadow.camera.left = -padX;
    keyLight.shadow.camera.right = padX;
    keyLight.shadow.camera.top = padZ;
    keyLight.shadow.camera.bottom = -padZ;
    keyLight.shadow.camera.near = 0.8;
    keyLight.shadow.camera.far = 4.4;
    keyLight.shadow.camera.updateProjectionMatrix();

    this.lightingRoot.add(keyLight);
    this.lightingRoot.add(keyLight.target);

    const lampSpan = spec.mode === 'snooker' ? 1.15 : 0.82;
    for (const lx of [-lampSpan, 0, lampSpan]) {
      const spot = new THREE.SpotLight(venue.spotColor, venue.spotIntensity, 8.8, Math.PI * 0.48, 0.88, 1.35);
      spot.position.set(lx, 1.56, 0);
      spot.target.position.set(lx * 0.92, 0, 0);
      this.lightingRoot.add(spot);
      this.lightingRoot.add(spot.target);
    }

    const addAccents = (color: number, intensity: number, positions: Array<[number, number, number]>): void => {
      for (const [sx, sy, sz] of positions) {
        const pt = new THREE.PointLight(color, intensity, 8.8, 1.5);
        pt.position.set(sx, sy, sz);
        this.lightingRoot.add(pt);
      }
    };

    if (this.currentVenueId === 'walnut_parlor') {
      addAccents(0xffcb8a, 1.85, [
        [-4.1, 1.35, -3.2],
        [4.1, 1.35, -3.2],
        [-4.1, 1.35, 3.2],
        [4.1, 1.35, 3.2],
      ]);
    } else if (this.currentVenueId === 'skyline_loft') {
      addAccents(0x5da4ff, 1.35, [
        [-2.8, 1.4, -3.5],
        [2.8, 1.4, -3.5],
      ]);
      addAccents(0xffc98b, 1.2, [[-4.6, 1.5, 0]]);
    } else if (this.currentVenueId === 'brick_pool_hall') {
      for (const [sx, sy, sz] of [
        [1.2, 1.2, -3.7],
        [4.9, 1.2, -0.4],
      ] as const) {
        const pt = new THREE.PointLight(0xff8e5c, 1.65, 8.8, 1.5);
        pt.position.set(sx, sy, sz);
        this.lightingRoot.add(pt);
        this.neonAccentLights.push(pt);
      }
      addAccents(0x52c8ff, 0.85, [[-2.6, 1.4, -3.7]]);
    } else if (this.currentVenueId === 'timber_studio') {
      addAccents(0xfff1d8, 1.25, [
        [-2.2, 1.4, -3.5],
        [2.2, 1.4, -3.5],
      ]);
      addAccents(0xffdfad, 0.85, [[-3.7, 1.15, -3.2]]);
    }
  }
  private disposeGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      child.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
    }
  }

  public rebuildTable(spec: TableSpec, feltTheme: FeltTheme): void {
    this.currentSpec = spec;
    this.currentFeltTheme = feltTheme;

    const prevFeltTheme = this.feltTextureKey.split(':')[1];
    this.disposeGroup(this.tableRoot);
    this.disposeGroup(this.pocketMarkersRoot);
    this.pocketMarkerMeshes.length = 0;

    const nextFeltKey = `${spec.mode}:${feltTheme}:${spec.halfL.toFixed(3)}:${spec.halfW.toFixed(3)}`;
    const feltThemeChanged = prevFeltTheme !== undefined && prevFeltTheme !== feltTheme;
    if (!this.feltTextures || nextFeltKey !== this.feltTextureKey) {
      let cachedFelt = this.feltTextureCache.get(nextFeltKey);
      if (!cachedFelt) {
        cachedFelt = createFeltTextures(feltTheme, spec);
        this.feltTextureCache.set(nextFeltKey, cachedFelt);
      }
      this.feltTextures = cachedFelt;
      this.feltTextureKey = nextFeltKey;
      if (feltThemeChanged) {
        this.resetClothBurnish();
      }
    }
    this.rebuildLighting(spec, feltTheme);
    const palette = FELT_PALETTES[feltTheme];
    const geom = buildCushionGeometry(spec);
    const { halfL, halfW, length, width, ballRadius, jawRadius } = spec;
    const { cushionNoseY: noseY, cushionTopY: railH, walnutTopY: railTopY } = getTableRailHeights(spec);
    const cushionThick = CUSHION_THICK;
    const woodBorder = WOOD_BORDER;

    // Physically-based worsted wool billiard cloth with Charlie microfiber velvet sheen
    const feltMat = new THREE.MeshPhysicalMaterial({
      map: this.feltTextures.map,
      normalMap: this.feltTextures.normalMap,
      normalScale: new THREE.Vector2(0.58, 0.58),
      roughnessMap: this.feltTextures.roughnessMap,
      roughness: 1.0,
      metalness: 0.0,
      sheen: 0.72,
      sheenRoughness: 0.68,
      sheenColor: new THREE.Color(palette.sheenHex),
      envMapIntensity: 0.35,
    });

    const cushionFeltMat = new THREE.MeshPhysicalMaterial({
      map: this.feltTextures.map,
      normalMap: this.feltTextures.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: this.feltTextures.roughnessMap,
      color: new THREE.Color(0xcad8cf),
      roughness: 0.96,
      metalness: 0.0,
      sheen: 0.56,
      sheenRoughness: 0.72,
      sheenColor: new THREE.Color(palette.sheenHex),
      envMapIntensity: 0.3,
    });

    const venue = VENUES[this.currentVenueId];
    const walnutMat = new THREE.MeshPhysicalMaterial({
      map: this.walnutTextures.map,
      normalMap: this.walnutTextures.normalMap,
      normalScale: new THREE.Vector2(0.065, 0.065),
      roughnessMap: this.walnutTextures.roughnessMap,
      color: new THREE.Color(venue.cabinetTintHex),
      roughness: venue.cabinetRoughness,
      metalness: 0.04,
      clearcoat: 0.38,
      clearcoatRoughness: 0.3,
      envMapIntensity: 0.82,
    });
    const featherStripMat = new THREE.MeshStandardMaterial({
      color: 0x22140d,
      roughness: 0.52,
      metalness: 0.05,
    });

    const brassMat = new THREE.MeshStandardMaterial({
      color: venue.hardwareHex,
      normalMap: this.metalNormalMap,
      normalScale: new THREE.Vector2(0.11, 0.11),
      roughness: venue.hardwareRoughness,
      metalness: venue.hardwareMetalness,
      envMapIntensity: 1.15,
    });

    const darkBrassMat = new THREE.MeshStandardMaterial({
      color: venue.hardwareDarkHex,
      normalMap: this.metalNormalMap,
      normalScale: new THREE.Vector2(0.09, 0.09),
      roughness: Math.min(0.6, venue.hardwareRoughness + 0.1),
      metalness: Math.max(0.35, venue.hardwareMetalness - 0.04),
    });

    const leatherMat = new THREE.MeshStandardMaterial({
      color: 0x201510,
      normalMap: this.leatherNormalMap,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughness: 0.68,
      metalness: 0.04,
    });
    const pocketFacingMat = new THREE.MeshStandardMaterial({
      color: 0x161210,
      roughness: 0.85,
      metalness: 0.02,
    });

    const pocketWellWallMat = new THREE.MeshStandardMaterial({
      map: this.pocketWellTexture,
      roughness: 0.92,
      metalness: 0.0,
      side: THREE.BackSide,
    });
    const pocketFloorMat = new THREE.MeshBasicMaterial({ color: 0x040303 });

    // 1. Real 3D Carved Slate Playing Bed with 6 Circular Pocket Cutouts (zero pasted-on black discs!)
    const outerHalfL = halfL + cushionThick + woodBorder;
    const outerHalfW = halfW + cushionThick + woodBorder;
    const bedHalfL = outerHalfL - 0.014;
    const bedHalfW = outerHalfW - 0.014;
    // Chamfer the 4 outer corners cleanly so green bed never peeks past curved corner brass plates
    const cCut = 0.072;
    const makeChamferedBedShape = (): THREE.Shape => {
      const s = new THREE.Shape();
      s.moveTo(-bedHalfL + cCut, -bedHalfW);
      s.lineTo(bedHalfL - cCut, -bedHalfW);
      s.lineTo(bedHalfL, -bedHalfW + cCut);
      s.lineTo(bedHalfL, bedHalfW - cCut);
      s.lineTo(bedHalfL - cCut, bedHalfW);
      s.lineTo(-bedHalfL + cCut, bedHalfW);
      s.lineTo(-bedHalfL, bedHalfW - cCut);
      s.lineTo(-bedHalfL, -bedHalfW + cCut);
      s.closePath();
      for (const p of spec.pockets) {
        const holePath = new THREE.Path();
        // After rotateX(-PI/2), shape (sx, sy) maps to world (sx, 0, -sy)
        holePath.absarc(p.dropX, -p.dropZ, p.dropRadius * 1.01, 0, Math.PI * 2, true);
        s.holes.push(holePath);
      }
      return s;
    };
    const bedShape = makeChamferedBedShape();

    // Thin 6mm cloth-wrapped slate top so zero vertical green wall peeks inside the recessed leather pocket wells
    const bedGeom = new THREE.ExtrudeGeometry(bedShape, {
      depth: 0.006,
      bevelEnabled: false,
      curveSegments: 36,
    });
    bedGeom.rotateX(-Math.PI / 2);
    bedGeom.translate(0, -0.006, 0);
    bedGeom.computeVertexNormals();
    {
      const pos = bedGeom.attributes.position;
      const uvs = new Float32Array(pos.count * 2);
      for (let i = 0; i < pos.count; i++) {
        uvs[i * 2] = (pos.getX(i) + halfL) / length;
        uvs[i * 2 + 1] = (pos.getZ(i) + halfW) / width;
      }
      bedGeom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    }
    const bed = new THREE.Mesh(bedGeom, feltMat);
    bed.receiveShadow = true;
    this.tableRoot.add(bed);

    // 1b. Exact signed-distance cushion overhang Multiplicative AO carved with matching smooth 6 pocket holes
    const aoPad = 0.03;
    const aoHalfL = halfL + aoPad;
    const aoHalfW = halfW + aoPad;
    const aoShape = makeChamferedBedShape();
    const aoGeom = new THREE.ShapeGeometry(aoShape, 36);
    aoGeom.rotateX(-Math.PI / 2);
    {
      const pos = aoGeom.attributes.position;
      const uvs = new Float32Array(pos.count * 2);
      for (let i = 0; i < pos.count; i++) {
        const u = Math.max(0, Math.min(1, (pos.getX(i) + aoHalfL) / (aoHalfL * 2)));
        const v = Math.max(0, Math.min(1, 1 - (pos.getZ(i) + aoHalfW) / (aoHalfW * 2)));
        uvs[i * 2] = u;
        uvs[i * 2 + 1] = v;
      }
      aoGeom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    }
    const aoMat = new THREE.MeshBasicMaterial({
      map: this.feltTextures.bedAoMap,
      blending: THREE.MultiplyBlending,
      premultipliedAlpha: true,
      transparent: true,
      depthWrite: false,
    });
    const bedAo = new THREE.Mesh(aoGeom, aoMat);
    bedAo.position.y = 0.0004;
    this.tableRoot.add(bedAo);

    // 1c. Delicate chalk-dust & playing-lane brushed wear patina carved with the same 6 pocket holes
    const patinaGeom = new THREE.ShapeGeometry(bedShape, 36);
    patinaGeom.rotateX(-Math.PI / 2);
    {
      const pos = patinaGeom.attributes.position;
      const uvs = new Float32Array(pos.count * 2);
      for (let i = 0; i < pos.count; i++) {
        const u = Math.max(0, Math.min(1, (pos.getX(i) + halfL) / length));
        const v = Math.max(0, Math.min(1, 1 - (pos.getZ(i) + halfW) / width));
        uvs[i * 2] = u;
        uvs[i * 2 + 1] = v;
      }
      patinaGeom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    }
    const patinaMat = new THREE.MeshBasicMaterial({
      map: this.feltTextures.bedPatinaMap,
      transparent: true,
      depthWrite: false,
    });
    const bedPatina = new THREE.Mesh(patinaGeom, patinaMat);
    bedPatina.position.y = 0.0006;
    this.tableRoot.add(bedPatina);

    // 2. Baize table markings (head string / baulk line, D-arc, spots)
    this.addTableMarkings(spec, palette.accent);

    // Helper: assign uniform physical box-projected UVs so cushion/wood textures match bed grain density
    const applyWorldUVs = (bufferGeom: THREE.BufferGeometry, repeatsPerMeter: number): void => {
      const pos = bufferGeom.attributes.position;
      const norm = bufferGeom.attributes.normal;
      if (!pos || !norm) return;
      const uvs = new Float32Array(pos.count * 2);
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const vz = pos.getZ(i);
        const ax = Math.abs(norm.getX(i));
        const ay = Math.abs(norm.getY(i));
        const az = Math.abs(norm.getZ(i));
        if (ay >= ax && ay >= az) {
          uvs[i * 2] = vx * repeatsPerMeter;
          uvs[i * 2 + 1] = vz * repeatsPerMeter;
        } else if (ax >= az) {
          uvs[i * 2] = vz * repeatsPerMeter;
          uvs[i * 2 + 1] = vy * repeatsPerMeter;
        } else {
          uvs[i * 2] = vx * repeatsPerMeter;
          uvs[i * 2 + 1] = vy * repeatsPerMeter;
        }
      }
      bufferGeom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    };

    // 3. Profiled K66 beveled cushion rails with exact shared cross-section for G1-continuous jaw knuckles
    const k66Curve = new THREE.Path();
    k66Curve.moveTo(0.014, 0.0);
    k66Curve.lineTo(0.002, noseY * 0.82);
    k66Curve.quadraticCurveTo(-0.001, noseY * 0.98, 0.004, noseY * 1.04);
    k66Curve.quadraticCurveTo(0.011, railH, 0.02, railH);
    const k66SampledPts = k66Curve.getPoints(12);

    const buildCushionProfile = (segLen: number): THREE.ExtrudeGeometry => {
      const shape = new THREE.Shape();
      shape.moveTo(k66SampledPts[0].x, k66SampledPts[0].y);
      for (let i = 1; i < k66SampledPts.length; i++) {
        shape.lineTo(k66SampledPts[i].x, k66SampledPts[i].y);
      }
      shape.lineTo(cushionThick + 0.004, railH);
      shape.lineTo(cushionThick + 0.004, 0.0);
      shape.closePath();
      const extrude = new THREE.ExtrudeGeometry(shape, {
        depth: segLen,
        bevelEnabled: false,
        curveSegments: 10,
      });
      extrude.translate(0, 0, -segLen * 0.5);
      extrude.computeVertexNormals();
      applyWorldUVs(extrude, 1.95);
      return extrude;
    };

    for (const seg of geom.segments) {
      if (seg.kind === 'rail') {
        const segLen = Math.hypot(seg.bx - seg.ax, seg.bz - seg.az);
        const midX = (seg.ax + seg.bx) * 0.5;
        const midZ = (seg.az + seg.bz) * 0.5;

        const cGeom = buildCushionProfile(segLen);
        const mesh = new THREE.Mesh(cGeom, cushionFeltMat);
        mesh.position.set(midX, 0, midZ);
        mesh.rotation.y = Math.atan2(seg.nz, -seg.nx);
        // Exact cushion overhang contact shadow is rendered via analytical signed-distance AO (zero shadow-map acne!)
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        this.tableRoot.add(mesh);
        // Dark recessed feather-strip inlay separating cushion cloth from walnut rail crown
        const stripGeom = new THREE.BoxGeometry(0.006, 0.004, segLen);
        const strip = new THREE.Mesh(stripGeom, featherStripMat);
        strip.position.set(
          midX - seg.nx * (cushionThick + 0.002),
          railH + 0.001,
          midZ - seg.nz * (cushionThick + 0.002)
        );
        strip.rotation.y = Math.atan2(seg.nz, -seg.nx);
        this.tableRoot.add(strip);
      } else if (seg.kind === 'bevel') {
        // Solid dark pocket-throat cheek block sealing the gap between the cushion jaw and circular pocket casting
        const segLen = Math.hypot(seg.bx - seg.ax, seg.bz - seg.az);
        if (segLen > 1e-4) {
          const dx = (seg.bx - seg.ax) / segLen;
          const dz = (seg.bz - seg.az) / segLen;
          const pk = spec.pockets[seg.pocketIndex];
          let visEnd = segLen;
          if (pk) {
            const ox = seg.ax - pk.dropX;
            const oz = seg.az - pk.dropZ;
            const targetR = pk.dropRadius * 1.045;
            const B = ox * dx + oz * dz;
            const C = ox * ox + oz * oz - targetR * targetR;
            const disc = B * B - C;
            if (disc >= 0) {
              const tEntry = -B - Math.sqrt(disc);
              if (tEntry > 0.002) visEnd = Math.min(segLen, tEntry + 0.008);
            }
          }
          const visStart = 0;
          const visLen = Math.max(0.01, visEnd - visStart);
          const midT = (visStart + visEnd) * 0.5;
          const midX = seg.ax + dx * midT;
          const midZ = seg.az + dz * midT;
          // Outward thickness fills the void behind the jaw up to the walnut rail and under the brass plate
          const cheekThick = spec.jawProfile === 'beveled' ? 0.036 : 0.034;
          const cheekH = railH + 0.004;
          const faceGeom = new THREE.BoxGeometry(cheekThick, cheekH, visLen);
          const face = new THREE.Mesh(faceGeom, pocketFacingMat);
          face.position.set(
            midX - seg.nx * (cheekThick * 0.5),
            cheekH * 0.5 - 0.004,
            midZ - seg.nz * (cheekThick * 0.5)
          );
          face.rotation.y = Math.atan2(seg.nz, -seg.nx);
          face.castShadow = false;
          face.receiveShadow = true;
          this.tableRoot.add(face);
        }
      }
    }

    // 4. Sculpted K66-profiled jaw knuckles sharing exact nose-to-crown radial offsets (zero bulge/step at rail seam)
    const jawLathePts: THREE.Vector2[] = [];
    for (let i = 0; i < k66SampledPts.length; i++) {
      const pt = k66SampledPts[i];
      jawLathePts.push(new THREE.Vector2(Math.max(0.001, jawRadius - pt.x), pt.y));
    }
    jawLathePts.push(new THREE.Vector2(0.0005, railH));
    const jawLatheGeom = new THREE.LatheGeometry(jawLathePts, 36);
    jawLatheGeom.computeVertexNormals();
    applyWorldUVs(jawLatheGeom, 1.95);
    for (const jaw of geom.jaws) {
      const knuckle = new THREE.Mesh(jawLatheGeom, cushionFeltMat);
      knuckle.position.set(jaw.cx, 0, jaw.cz);
      knuckle.castShadow = false;
      knuckle.receiveShadow = true;
      this.tableRoot.add(knuckle);
    }
    // 5. Handcrafted Beveled Solid Walnut Top Rails + Molded Skirt + Brass Apron Trim
    const railBodyBottom = -0.072;

    const buildWalnutRailProfile = (segLen: number): THREE.ExtrudeGeometry => {
      // X = 0 is inner rail edge (meets cushion at halfL/W + cushionThick), X = woodBorder is outer lip
      const shape = new THREE.Shape();
      shape.moveTo(0.0, railBodyBottom);
      shape.lineTo(0.0, railH + 0.001);
      shape.quadraticCurveTo(0.002, railTopY, 0.012, railTopY); // smooth inner crown
      shape.lineTo(woodBorder - 0.018, railTopY);
      shape.quadraticCurveTo(woodBorder, railTopY, woodBorder, railTopY - 0.016); // bullnose outer crown
      shape.lineTo(woodBorder, -0.022);
      shape.lineTo(woodBorder - 0.012, -0.036); // stepped lower molding lip
      shape.lineTo(woodBorder - 0.012, railBodyBottom);
      shape.closePath();

      const extrude = new THREE.ExtrudeGeometry(shape, {
        depth: segLen,
        bevelEnabled: true,
        bevelThickness: 0.005,
        bevelSize: 0.004,
        bevelSegments: 3,
        curveSegments: 8,
      });
      extrude.translate(0, 0, -segLen * 0.5);
      extrude.computeVertexNormals();
      applyWorldUVs(extrude, 1.35);
      return extrude;
    };

    const addProfiledWoodRail = (
      midX: number,
      midZ: number,
      segLen: number,
      nx: number,
      nz: number
    ): void => {
      const rGeom = buildWalnutRailProfile(segLen);
      const mesh = new THREE.Mesh(rGeom, walnutMat);
      mesh.position.set(midX, 0, midZ);
      // Align local +X (outward) with (-nx, 0, -nz)
      mesh.rotation.y = Math.atan2(nz, -nx);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.tableRoot.add(mesh);
    };

    // Tighten gaps so walnut rails seat directly beneath the flush cast-brass pocket plates
    const sideGap = spec.sideMouth * 0.5 + 0.022;
    const cornerGap = spec.cornerMouth * 0.5 + 0.026;
    const longSegLen = halfL - sideGap - cornerGap;
    const endSegLen = width - cornerGap * 2;

    for (const sz of [-1, 1] as const) {
      const zInner = sz * (halfW + cushionThick);
      const nz = -sz;
      addProfiledWoodRail((-halfL + cornerGap - sideGap) * 0.5, zInner, longSegLen, 0, nz);
      addProfiledWoodRail((sideGap + halfL - cornerGap) * 0.5, zInner, longSegLen, 0, nz);
    }
    for (const sx of [-1, 1] as const) {
      const xInner = sx * (halfL + cushionThick);
      const nx = -sx;
      addProfiledWoodRail(xInner, 0, endSegLen, nx, 0);
    }

    // Inlaid Mother-of-Pearl Diamond Sights (true lozenge diamond inlays flush on walnut rail)
    const sightMat = new THREE.MeshPhysicalMaterial({
      color: 0xf4ecda,
      roughness: 0.16,
      metalness: 0.12,
      clearcoat: 0.9,
      clearcoatRoughness: 0.1,
    });
    const diamondShape = new THREE.Shape();
    diamondShape.moveTo(0, 0.0085);
    diamondShape.lineTo(0.0046, 0);
    diamondShape.lineTo(0, -0.0085);
    diamondShape.lineTo(-0.0046, 0);
    diamondShape.closePath();
    const diamondGeom = new THREE.ExtrudeGeometry(diamondShape, {
      depth: 0.0018,
      bevelEnabled: false,
    });
    diamondGeom.rotateX(-Math.PI / 2);

    for (let i = 1; i <= 7; i++) {
      if (i === 4) continue;
      const x = -halfL + (length * i) / 8;
      for (const sz of [-1, 1] as const) {
        const s = new THREE.Mesh(diamondGeom, sightMat);
        s.position.set(x, railTopY + 0.0004, sz * (halfW + cushionThick + woodBorder * 0.48));
        s.rotation.y = Math.PI / 2;
        this.tableRoot.add(s);
      }
    }
    for (let i = 1; i <= 3; i++) {
      const z = -halfW + (width * i) / 4;
      for (const sx of [-1, 1] as const) {
        const s = new THREE.Mesh(diamondGeom, sightMat);
        s.position.set(sx * (halfL + cushionThick + woodBorder * 0.48), railTopY + 0.0004, z);
        this.tableRoot.add(s);
      }
    }

    // 6. Handcrafted Recessed 3D Pockets: cloth-rolled slate lip, depth-shaded leather wells, flush cast-brass plates & hoods
    for (const p of spec.pockets) {
      const outAngle = Math.atan2(p.inZ, p.inX);

      // Open-top depth-shaded 3D leather pocket well seated flush against the carved slate rim (y = 0 -> -0.155m)
      const wellWall = new THREE.Mesh(
        new THREE.CylinderGeometry(p.dropRadius * 1.015, p.dropRadius * 0.88, 0.156, 32, 1, true),
        pocketWellWallMat
      );
      wellWall.position.set(p.dropX, -0.0785, p.dropZ);
      this.tableRoot.add(wellWall);

      // Subtle dark slate bevel collar right at y = -0.002 sealing the cloth-to-leather edge seamlessly
      const rimCollar = new THREE.Mesh(
        new THREE.CylinderGeometry(p.dropRadius * 1.008, p.dropRadius * 1.008, 0.008, 32, 1, true),
        pocketFacingMat
      );
      rimCollar.material.side = THREE.DoubleSide;
      rimCollar.position.set(p.dropX, -0.004, p.dropZ);
      this.tableRoot.add(rimCollar);

      // Deep dark pocket bottom floor
      const wellFloor = new THREE.Mesh(
        new THREE.CircleGeometry(p.dropRadius * 0.9, 24),
        pocketFloorMat
      );
      wellFloor.rotation.x = -Math.PI / 2;
      wellFloor.position.set(p.dropX, -0.152, p.dropZ);
      this.tableRoot.add(wellFloor);

      // Matte dark-leather upper throat liner tucked cleanly beneath the brass pocket plate
      const linerArc = p.kind === 'corner' ? Math.PI * 1.18 : Math.PI * 1.02;
      const linerHeight = Math.max(0.02, railTopY - 0.004);
      const linerGeom = new THREE.CylinderGeometry(
        p.dropRadius * 1.045,
        p.dropRadius * 1.02,
        linerHeight,
        28,
        1,
        true,
        0,
        linerArc
      );
      const liner = new THREE.Mesh(linerGeom, leatherMat);
      liner.material.side = THREE.DoubleSide;
      liner.rotation.y = Math.PI * 0.5 - outAngle - linerArc * 0.5;
      liner.position.set(p.dropX, linerHeight * 0.5 - 0.004, p.dropZ);
      liner.castShadow = false;
      this.tableRoot.add(liner);

      // Open-ended outer leather drop basket visible below table apron
      const basket = new THREE.Mesh(
        new THREE.CylinderGeometry(p.dropRadius * 1.12, p.dropRadius * 0.84, 0.16, 20, 1, true),
        leatherMat
      );
      basket.position.set(p.dropX, -0.105, p.dropZ);
      this.tableRoot.add(basket);

      // Flush Cast-Brass Pocket Plate trimmed cleanly to the walnut rail outer edge
      const plateArc = p.kind === 'corner' ? Math.PI * 1.24 : Math.PI * 1.04;
      const plateInnerR = p.dropRadius * 1.04;
      const distToOuterEdge =
        p.kind === 'side'
          ? Math.max(plateInnerR + 0.018, outerHalfW - Math.abs(p.dropZ) + 0.006)
          : Math.max(
              plateInnerR + 0.024,
              Math.hypot(outerHalfL - Math.abs(p.dropX), outerHalfW - Math.abs(p.dropZ)) * 0.96
            );
      const plateOuterR = Math.min(plateInnerR + 0.058, distToOuterEdge);
      const plateShape = new THREE.Shape();
      plateShape.absarc(0, 0, plateOuterR, -plateArc * 0.5, plateArc * 0.5, false);
      plateShape.absarc(0, 0, plateInnerR, plateArc * 0.5, -plateArc * 0.5, true);
      plateShape.closePath();

      const plateGeom = new THREE.ExtrudeGeometry(plateShape, {
        depth: 0.011,
        bevelEnabled: true,
        bevelThickness: 0.002,
        bevelSize: 0.002,
        bevelSegments: 2,
        curveSegments: 28,
      });
      plateGeom.rotateX(Math.PI / 2);
      const plate = new THREE.Mesh(plateGeom, brassMat);
      plate.rotation.y = -outAngle;
      plate.position.set(p.dropX, railTopY + 0.0012, p.dropZ);
      plate.castShadow = false;
      plate.receiveShadow = true;
      this.tableRoot.add(plate);

      // Solid 3D pocket casting body spanning from brass plate down to walnut apron bottom (zero see-through gaps)
      const bodyDepth = railTopY - railBodyBottom - 0.006;
      const bodyGeom = new THREE.ExtrudeGeometry(plateShape, {
        depth: bodyDepth,
        bevelEnabled: false,
        curveSegments: 28,
      });
      bodyGeom.rotateX(Math.PI / 2);
      const pocketBody = new THREE.Mesh(bodyGeom, leatherMat);
      pocketBody.rotation.y = -outAngle;
      pocketBody.position.set(p.dropX, railTopY - 0.006, p.dropZ);
      pocketBody.castShadow = false;
      pocketBody.receiveShadow = true;
      this.tableRoot.add(pocketBody);

      // Low-profile contoured leather pocket rim nested flush along inner brass edge with rounded end caps
      const hoodArc = p.kind === 'corner' ? Math.PI * 1.04 : Math.PI * 0.9;
      const hoodR = plateInnerR + 0.003;
      const hoodTubeR = 0.0065;
      const hoodScaleY = 0.58;
      const hoodY = railTopY + 0.0015;
      const hoodGeom = new THREE.TorusGeometry(hoodR, hoodTubeR, 14, 32, hoodArc);
      hoodGeom.rotateX(Math.PI / 2);
      const hood = new THREE.Mesh(hoodGeom, leatherMat);
      hood.rotation.y = -(outAngle - hoodArc * 0.5);
      hood.scale.set(1, hoodScaleY, 1);
      hood.position.set(p.dropX, hoodY, p.dropZ);
      hood.castShadow = false;
      this.tableRoot.add(hood);

      const capGeom = new THREE.SphereGeometry(hoodTubeR, 12, 10);
      for (const sideSign of [-1, 1] as const) {
        const capAng = outAngle + sideSign * hoodArc * 0.5;
        const cap = new THREE.Mesh(capGeom, leatherMat);
        cap.scale.set(1, hoodScaleY, 1);
        cap.position.set(p.dropX + Math.cos(capAng) * hoodR, hoodY, p.dropZ + Math.sin(capAng) * hoodR);
        cap.castShadow = false;
        this.tableRoot.add(cap);
      }

      // Interactive pocket call indicator ring
      const markerGeom = new THREE.RingGeometry(p.dropRadius * 0.72, p.dropRadius * 1.04, 28);
      markerGeom.rotateX(-Math.PI / 2);
      const markerMat = new THREE.MeshBasicMaterial({
        color: 0xf4c542,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
      });
      const marker = new THREE.Mesh(markerGeom, markerMat);
      marker.position.set(p.dropX, 0.004, p.dropZ);
      marker.userData = { pocketIndex: p.index };
      marker.visible = false;
      this.pocketMarkersRoot.add(marker);
      this.pocketMarkerMeshes.push(marker);
    }

    // 7. Table cabinet apron + subtle inlaid brass pinstripe + turned walnut legs
    // Built with recessed inner chassis + open pocket bays so zero wood or brass occludes the 6 pocket wells
    const apronHalfX = outerHalfL * 0.97;
    const apronHalfZ = outerHalfW * 0.95;
    const apronH = 0.2;
    const apronY = -0.15;
    const skirtThick = 0.036;

    const innerChassis = new THREE.Mesh(
      new THREE.BoxGeometry(Math.max(0.4, (halfL - 0.085) * 2), apronH, Math.max(0.4, (halfW - 0.085) * 2)),
      walnutMat
    );
    innerChassis.position.y = apronY;
    innerChassis.castShadow = true;
    innerChassis.receiveShadow = true;
    this.tableRoot.add(innerChassis);

    const addApronPanel = (
      cx: number,
      cz: number,
      sizeX: number,
      sizeZ: number,
      trimOffsetX: number,
      trimOffsetZ: number
    ): void => {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(sizeX, apronH, sizeZ), walnutMat);
      panel.position.set(cx, apronY, cz);
      panel.castShadow = true;
      panel.receiveShadow = true;
      this.tableRoot.add(panel);

      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(sizeX + Math.abs(trimOffsetX) * 2, 0.008, sizeZ + Math.abs(trimOffsetZ) * 2),
        darkBrassMat
      );
      trim.position.set(cx + trimOffsetX, -0.072, cz + trimOffsetZ);
      this.tableRoot.add(trim);
    };

    for (const sz of [-1, 1] as const) {
      const cz = sz * (apronHalfZ - skirtThick * 0.5);
      addApronPanel((-halfL + cornerGap - sideGap) * 0.5, cz, longSegLen, skirtThick, 0, sz * 0.002);
      addApronPanel((sideGap + halfL - cornerGap) * 0.5, cz, longSegLen, skirtThick, 0, sz * 0.002);
    }
    for (const sx of [-1, 1] as const) {
      const cx = sx * (apronHalfX - skirtThick * 0.5);
      addApronPanel(cx, 0, skirtThick, endSegLen, sx * 0.002, 0);
    }

    const legXCoords =
      spec.mode === 'snooker' ? [-halfL * 0.85, 0, halfL * 0.85] : [-halfL * 0.82, halfL * 0.82];
    const legZCoords = [-halfW * 0.82, halfW * 0.82];
    for (const lx of legXCoords) {
      for (const lz of legZCoords) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.048, 0.62, 16), walnutMat);
        leg.position.set(lx, -0.51, lz);
        leg.castShadow = true;
        this.tableRoot.add(leg);

        const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.062, 0.05, 16), brassMat);
        foot.position.set(lx, -0.795, lz);
        this.tableRoot.add(foot);
      }
    }

    // Two blue chalk cubes resting cleanly on the walnut rails
    const chalkMat = new THREE.MeshStandardMaterial({ color: 0x205d99, roughness: 0.9 });
    for (const [cx, cz] of [
      [-halfL * 0.45, -(halfW + cushionThick + woodBorder * 0.45)],
      [halfL * 0.45, halfW + cushionThick + woodBorder * 0.45],
    ]) {
      const chalk = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.024, 0.024), chalkMat);
      chalk.position.set(cx, railTopY + 0.012, cz);
      chalk.rotation.y = 0.35;
      chalk.castShadow = true;
      this.tableRoot.add(chalk);
    }

    // 8. Mode-matched under-apron billiard props: brass hooks + ash rest stick with spider head (+Z skirt)
    //    and wooden 15-ball triangle / 9-ball diamond rack hung on foot-apron peg (+X skirt)
    const restStickLen = Math.min(length * 0.56, 1.32);
    const restZ = apronHalfZ + 0.022;
    const restY = -0.185;
    for (const hx of [-restStickLen * 0.32, restStickLen * 0.32]) {
      // Keep hooks cleanly clear of the center side pocket bay (|x| > sideGap + 0.06)
      const safeHx = Math.abs(hx) < sideGap + 0.08 ? Math.sign(hx || 1) * (sideGap + 0.14) : hx;
      const hookStem = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.036, 8).rotateX(Math.PI / 2), brassMat);
      hookStem.position.set(safeHx, restY + 0.008, apronHalfZ + 0.008);
      this.tableRoot.add(hookStem);
      const hookLip = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.022, 8), brassMat);
      hookLip.position.set(safeHx, restY + 0.012, restZ + 0.008);
      this.tableRoot.add(hookLip);
    }
    const ashShaftMat = new THREE.MeshStandardMaterial({ color: 0xd8b882, roughness: 0.38 });
    const restShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0065, 0.0105, restStickLen, 12).rotateZ(Math.PI / 2),
      ashShaftMat
    );
    restShaft.position.set(0, restY, restZ);
    this.tableRoot.add(restShaft);
    // Brass cross/spider rest head at +X end of rest shaft
    const spiderX = restStickLen * 0.5 + 0.012;
    const spiderHub = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.024, 10).rotateZ(Math.PI / 2), brassMat);
    spiderHub.position.set(spiderX, restY, restZ);
    this.tableRoot.add(spiderHub);
    for (const ang of [-0.65, 0.65]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.058, 0.006), brassMat);
      arm.position.set(spiderX + 0.008, restY, restZ);
      arm.rotation.x = ang;
      this.tableRoot.add(arm);
    }

    // Wooden ball rack on foot-end (+X) apron brass peg
    const pegX = apronHalfX + 0.018;
    const pegY = -0.115;
    const rackPeg = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.036, 10).rotateZ(Math.PI / 2), brassMat);
    rackPeg.position.set(apronHalfX + 0.008, pegY, 0);
    this.tableRoot.add(rackPeg);

    const rackGroup = new THREE.Group();
    rackGroup.position.set(pegX + 0.008, pegY, 0);
    rackGroup.rotation.y = Math.PI / 2;
    const rackSlatThick = 0.01;
    const rackDepth = 0.026;
    if (spec.mode === 'nineBall') {
      // 9-ball wooden diamond rack hanging from top vertex
      const sideLen = ballRadius * 6.6;
      const halfAngle = (32 * Math.PI) / 180;
      const dx = Math.sin(halfAngle) * sideLen;
      const dy = Math.cos(halfAngle) * sideLen;
      for (const [x0, y0, x1, y1] of [
        [0, 0, -dx, -dy],
        [0, 0, dx, -dy],
        [-dx, -dy, 0, -dy * 2],
        [dx, -dy, 0, -dy * 2],
      ] as const) {
        const len = Math.hypot(x1 - x0, y1 - y0);
        const slat = new THREE.Mesh(new THREE.BoxGeometry(len, rackSlatThick, rackDepth), walnutMat);
        slat.position.set((x0 + x1) * 0.5, (y0 + y1) * 0.5, 0);
        slat.rotation.z = Math.atan2(y1 - y0, x1 - x0);
        rackGroup.add(slat);
      }
    } else {
      // 15-ball equilateral wooden triangle rack hanging from apex
      const triSide = ballRadius * 11.1;
      const triH = triSide * (Math.sqrt(3) * 0.5);
      for (const [x0, y0, x1, y1] of [
        [0, 0, -triSide * 0.5, -triH],
        [0, 0, triSide * 0.5, -triH],
        [-triSide * 0.5, -triH, triSide * 0.5, -triH],
      ] as const) {
        const len = Math.hypot(x1 - x0, y1 - y0);
        const slat = new THREE.Mesh(new THREE.BoxGeometry(len, rackSlatThick, rackDepth), walnutMat);
        slat.position.set((x0 + x1) * 0.5, (y0 + y1) * 0.5, 0);
        slat.rotation.z = Math.atan2(y1 - y0, x1 - x0);
        rackGroup.add(slat);
      }
    }
    this.tableRoot.add(rackGroup);

    // Reset ball meshes so radii match new spec (57.15mm vs 52.50mm)
    this.clearBalls();
    this.ballInHandRing.scale.setScalar(ballRadius / 0.028575);

    // One-shot scene-baked 128x128 PMREM reflection probe (cached per venueId:feltTheme)
    this.scene.environment = this.bakeOrGetSceneProbe(this.currentVenueId, feltTheme);
  }

  private addTableMarkings(spec: TableSpec, lineColor: string): void {
    const lineMat = new THREE.MeshBasicMaterial({
      color: lineColor,
      transparent: true,
      opacity: 0.42,
    });
    const y = 0.0008;

    // Head string / Baulk line
    const lineGeom = new THREE.PlaneGeometry(0.003, spec.width);
    lineGeom.rotateX(-Math.PI / 2);
    const baulkLine = new THREE.Mesh(lineGeom, lineMat);
    baulkLine.position.set(spec.headStringX, y, 0);
    this.tableRoot.add(baulkLine);

    const addSpot = (x: number, z: number, r: number = 0.006): void => {
      const dot = new THREE.Mesh(new THREE.CircleGeometry(r, 16), lineMat);
      dot.rotation.x = -Math.PI / 2;
      dot.position.set(x, y + 0.0002, z);
      this.tableRoot.add(dot);
    };

    if (spec.mode === 'snooker') {
      // D-zone semicircle toward -x (baulk end)
      const dCurvePts: THREE.Vector3[] = [];
      const steps = 40;
      for (let i = 0; i <= steps; i++) {
        const a = Math.PI * 0.5 + (Math.PI * i) / steps;
        dCurvePts.push(
          new THREE.Vector3(
            SNOOKER_SPOTS.baulkX + Math.cos(a) * SNOOKER_SPOTS.dRadius,
            y + 0.0003,
            Math.sin(a) * SNOOKER_SPOTS.dRadius
          )
        );
      }
      const dGeom = new THREE.BufferGeometry().setFromPoints(dCurvePts);
      const dLine = new THREE.Line(
        dGeom,
        new THREE.LineBasicMaterial({ color: lineColor, transparent: true, opacity: 0.48 })
      );
      this.tableRoot.add(dLine);

      addSpot(SNOOKER_SPOTS.yellow.x, SNOOKER_SPOTS.yellow.z);
      addSpot(SNOOKER_SPOTS.green.x, SNOOKER_SPOTS.green.z);
      addSpot(SNOOKER_SPOTS.brown.x, SNOOKER_SPOTS.brown.z);
      addSpot(SNOOKER_SPOTS.blue.x, SNOOKER_SPOTS.blue.z);
      addSpot(SNOOKER_SPOTS.pink.x, SNOOKER_SPOTS.pink.z);
      addSpot(SNOOKER_SPOTS.black.x, SNOOKER_SPOTS.black.z);
    } else {
      addSpot(spec.footSpotX, 0, 0.007);
      addSpot(spec.centerSpotX, 0, 0.005);
    }
  }

  private clearBalls(): void {
    this.disposeGroup(this.ballsRoot);
    for (const mat of this.ballMaterials.values()) {
      mat.map?.dispose();
      mat.dispose();
    }
    this.ballMeshes.clear();
    this.ballShadowMeshes.clear();
    this.ballMaterials.clear();
    this.disposeGroup(this.targetRingsRoot);
    this.targetRingMeshes.clear();
    this.targetRingSpecRadius = 0;
  }

  public syncBalls(balls: BallState[], spec: TableSpec): void {
    const R = spec.ballRadius;

    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      let mesh = this.ballMeshes.get(b.id);
      let shadow = this.ballShadowMeshes.get(b.id);

      if (!mesh) {
        const tex =
          spec.mode === 'snooker'
            ? createSnookerBallTexture(b.colorHex, b.kind === 'cue')
            : createPoolBallTexture(b.number, b.colorHex);
        const mat = new THREE.MeshPhysicalMaterial({
          map: tex,
          roughness: 0.075,
          metalness: 0.02,
          clearcoat: 1.0,
          clearcoatRoughness: 0.04,
          envMapIntensity: 1.35,
        });
        const geom = new THREE.SphereGeometry(R, 36, 24);
        mesh = new THREE.Mesh(geom, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.ballsRoot.add(mesh);
        this.ballMeshes.set(b.id, mesh);
        this.ballMaterials.set(b.id, mat);

        const shadowGeom = new THREE.PlaneGeometry(R * 2.75, R * 2.75);
        shadowGeom.rotateX(-Math.PI / 2);
        const shadowMat = new THREE.MeshBasicMaterial({
          map: this.shadowBlobTexture,
          transparent: true,
          depthWrite: false,
        });
        shadow = new THREE.Mesh(shadowGeom, shadowMat);
        shadow.position.y = 0.0009;
        this.ballsRoot.add(shadow);
        this.ballShadowMeshes.set(b.id, shadow);
      }

      const visible = b.active && !b.pocketed;
      mesh.visible = visible;

      if (visible) {
        mesh.position.set(b.x, b.y, b.z);
        mesh.quaternion.set(b.qx, b.qy, b.qz, b.qw);

        const mat = this.ballMaterials.get(b.id);
        if (mat) {
          const fadeTopY = R * 0.75;
          if (b.y < fadeTopY) {
            const depthRatio = Math.max(
              0.03,
              Math.min(1, (b.y - POCKET_SETTLE_Y) / (fadeTopY - POCKET_SETTLE_Y))
            );
            const shade = Math.pow(depthRatio, 1.6);
            mat.color.setRGB(shade, shade, shade);
            mat.envMapIntensity = 1.35 * shade;
            mat.clearcoat = shade;
          } else {
            mat.color.setRGB(1, 1, 1);
            mat.envMapIntensity = 1.35;
            mat.clearcoat = 1.0;
          }
        }

        if (shadow) {
          const lip = queryPocketLip(b.x, b.z, spec);
          const lipFade =
            lip && lip.overhang > -R * 0.25
              ? Math.max(0, 1 - (lip.overhang + R * 0.25) / (R * 0.65))
              : 1;
          const airFade = Math.max(0, 1 - Math.abs(b.y - R) * 4.5);
          const visFactor = lipFade * airFade;
          shadow.visible = visFactor > 0.02;
          if (shadow.visible) {
            shadow.position.set(b.x, 0.0009, b.z);
            const heightFactor = Math.max(0.35, 1 - Math.abs(b.y - R) * 2.5);
            shadow.scale.setScalar(heightFactor);
            (shadow.material as THREE.MeshBasicMaterial).opacity = visFactor;
          }
        }
      } else if (shadow) {
        shadow.visible = false;
      }
    }
  }

  public setBallInHandIndicator(visible: boolean, x: number, z: number, valid: boolean): void {
    this.ballInHandRing.visible = visible;
    if (!visible) return;
    this.ballInHandRing.position.set(x, 0.0025, z);
    const mat = this.ballInHandRing.material as THREE.MeshBasicMaterial;
    mat.color.setHex(valid ? 0x4de096 : 0xe84848);
  }
  public setPracticeTargetZone(
    visible: boolean,
    x: number,
    z: number,
    radius: number,
    timeSec: number
  ): void {
    this.practiceZoneGroup.visible = visible;
    if (!visible) return;
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 3.8);
    this.practiceZoneGroup.position.set(x, 0.0028, z);
    this.practiceZoneGroup.scale.set(radius, 1, radius);
    (this.practiceZoneDisc.material as THREE.MeshBasicMaterial).opacity = 0.16 + 0.1 * pulse;
    (this.practiceZoneRing.material as THREE.MeshBasicMaterial).opacity = 0.68 + 0.28 * pulse;
  }

  public pickBallAtScreen(ndcX: number, ndcY: number, balls: readonly BallState[]): number | null {
    if (!this.currentSpec) return null;
    const pt = this.screenToTablePoint(ndcX, ndcY);
    if (!pt) return null;
    const pickR = this.currentSpec.ballRadius * 2.2;
    let bestId: number | null = null;
    let bestDist = pickR;
    for (const b of balls) {
      if (!b.active || b.pocketed) continue;
      const d = Math.hypot(pt.x - b.x, pt.z - b.z);
      if (d < bestDist) {
        bestDist = d;
        bestId = b.id;
      }
    }
    return bestId;
  }
  public setTargetHighlights(
    balls: BallState[],
    legalTargetIds: readonly number[],
    aimedBallId: number | null,
    isBreakShot: boolean,
    visible: boolean,
    timeSec: number
  ): void {
    this.targetRingsRoot.visible = visible;
    if (!visible || !this.currentSpec) return;

    const R = this.currentSpec.ballRadius;
    if (Math.abs(this.targetRingSpecRadius - R) > 1e-5) {
      this.disposeGroup(this.targetRingsRoot);
      this.targetRingMeshes.clear();
      this.targetRingSpecRadius = R;
    }

    const legalSet = new Set<number>(legalTargetIds);
    // On Chinese 8-Ball full 15-ball break, highlight only the frontmost head ball to avoid 15 overlapping rings
    let breakHeadBallId: number | null = null;
    if (isBreakShot && legalSet.size >= 14) {
      let minX = Infinity;
      for (const b of balls) {
        if (b.active && !b.pocketed && b.id !== 0 && legalSet.has(b.id) && b.x < minX) {
          minX = b.x;
          breakHeadBallId = b.id;
        }
      }
    }

    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 4.2);
    const activeRingIds = new Set<number>();

    for (const b of balls) {
      if (!b.active || b.pocketed || b.id === 0) continue;
      const isLegal = legalSet.has(b.id);
      const isAimed = aimedBallId === b.id;
      const showLegalRing = breakHeadBallId !== null ? b.id === breakHeadBallId : isLegal;
      const showIllegalRing = isAimed && !isLegal;

      if (!showLegalRing && !showIllegalRing) continue;
      activeRingIds.add(b.id);

      let ring = this.targetRingMeshes.get(b.id);
      if (!ring) {
        const geom = new THREE.RingGeometry(R * 1.18, R * 1.48, 32);
        geom.rotateX(-Math.PI / 2);
        const mat = new THREE.MeshBasicMaterial({
          color: 0x4de096,
          transparent: true,
          opacity: 0.55,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        ring = new THREE.Mesh(geom, mat);
        this.targetRingsRoot.add(ring);
        this.targetRingMeshes.set(b.id, ring);
      }

      ring.visible = true;
      ring.position.set(b.x, 0.0022, b.z);
      const mat = ring.material as THREE.MeshBasicMaterial;
      if (showIllegalRing) {
        mat.color.setHex(0xff4d4f);
        mat.opacity = 0.68 + 0.28 * pulse;
        ring.scale.setScalar(1.06 + 0.08 * pulse);
      } else if (isAimed) {
        mat.color.setHex(0x63f7b0);
        mat.opacity = 0.85 + 0.14 * pulse;
        ring.scale.setScalar(1.06 + 0.06 * pulse);
      } else {
        // Keep multiple legal rings delicate and unobtrusive; single-target balls slightly brighter
        const isSingle = legalSet.size === 1 || breakHeadBallId !== null;
        mat.color.setHex(isSingle ? 0xf5d061 : 0x4de096);
        mat.opacity = isSingle ? 0.55 + 0.25 * pulse : 0.34 + 0.16 * pulse;
        ring.scale.setScalar(1.0 + (isSingle ? 0.06 * pulse : 0.03 * pulse));
      }
    }

    for (const [id, ring] of this.targetRingMeshes.entries()) {
      if (!activeRingIds.has(id)) {
        ring.visible = false;
      }
    }
  }

  public setPocketCallMarkers(visible: boolean, selectedPocket: number | null): void {
    for (let i = 0; i < this.pocketMarkerMeshes.length; i++) {
      const m = this.pocketMarkerMeshes[i];
      m.visible = visible;
      if (visible) {
        const mat = m.material as THREE.MeshBasicMaterial;
        const isSelected = selectedPocket === i;
        mat.color.setHex(isSelected ? 0x4de096 : 0xf4c542);
        mat.opacity = isSelected ? 0.95 : 0.45;
      }
    }
  }

  public screenToTablePoint(ndcX: number, ndcY: number): { x: number; z: number } | null {
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const hit = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.slatePlane, hit)) {
      return { x: hit.x, z: hit.z };
    }
    return null;
  }

  public pickPocketAtScreen(ndcX: number, ndcY: number): number | null {
    if (!this.currentSpec) return null;
    const pt = this.screenToTablePoint(ndcX, ndcY);
    if (!pt) return null;
    for (const p of this.currentSpec.pockets) {
      const dist = Math.hypot(pt.x - p.dropX, pt.z - p.dropZ);
      if (dist <= p.dropRadius * 2.1) {
        return p.index;
      }
    }
    return null;
  }

  public getFeltTheme(): FeltTheme {
    return this.currentFeltTheme;
  }

  public resize(width: number, height: number): void {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private setLampFixtureOpacity(opacity: number): void {
    const clamped = Math.max(0, Math.min(1, opacity));
    if (Math.abs(clamped - this.lastLampOpacity) < 0.004) return;
    this.lastLampOpacity = clamped;
    const isTrans = clamped < 0.995;
    const seen = new Set<THREE.Material>();
    this.lampFixtureRoot.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mat = obj.material;
      if (mat instanceof THREE.ShaderMaterial || seen.has(mat)) return;
      seen.add(mat);
      mat.transparent = isTrans;
      mat.opacity = clamped;
      mat.needsUpdate = true;
    });
    for (const coneMat of this.volumetricCones) {
      coneMat.uniforms.uOpacity.value = this.roomPresenceEnabled ? 0.095 * clamped : 0;
    }
  }

  public updateAtmosphere(nowSec: number): void {
    this.dustMoteUniforms.uTime.value = nowSec;
    if (!this.roomPresenceEnabled) return;

    if (this.currentVenueId === 'walnut_parlor') {
      const pulse = 0.95 + 0.035 * Math.sin(nowSec * 2.1) + 0.015 * Math.sin(nowSec * 5.3);
      for (const m of this.parlorSconceMaterials) m.emissiveIntensity = pulse;
      if (this.parlorClockMinuteHand && this.parlorClockSecondHand) {
        const now = new Date();
        const sec = now.getSeconds() + now.getMilliseconds() * 0.001;
        const min = now.getMinutes() + sec / 60;
        this.parlorClockSecondHand.rotation.z = -(sec / 60) * Math.PI * 2;
        this.parlorClockMinuteHand.rotation.z = -(min / 60) * Math.PI * 2;
      }
    } else if (this.currentVenueId === 'brick_pool_hall') {
      const hum = 0.96 + 0.04 * Math.sin(nowSec * Math.PI * 2 * 1.7);
      const dip = Math.sin(nowSec * 0.73) > 0.965 ? 0.88 + 0.08 * Math.sin(nowSec * Math.PI * 2 * 19) : 1.0;
      const level = hum * dip;
      for (const m of this.neonSignMaterials) {
        m.color.setScalar(level);
      }
      for (const l of this.neonAccentLights) {
        l.intensity = 1.65 * level;
      }
    } else if (this.currentVenueId === 'skyline_loft') {
      for (let i = 0; i < this.skylineBeaconMats.length; i++) {
        const wave = 0.5 + 0.5 * Math.sin(nowSec * Math.PI * 2 * 0.45 + i * 2.1);
        this.skylineBeaconMats[i].opacity = 0.18 + 0.82 * Math.pow(wave, 3);
      }
    } else if (this.currentVenueId === 'timber_studio') {
      const sway = Math.sin(nowSec * Math.PI * 2 * 0.18) * 0.0065;
      for (const m of this.shojiSwayMaterials) {
        if (m.map) m.map.offset.x = sway;
      }
    }
  }

  public render(): void {
    // Smooth camera-height lamp fade across 1.18 m -> 1.58 m (replaces hard y < 1.28 pop-off)
    const fade = Math.max(0, Math.min(1, 1 - (this.camera.position.y - 1.18) / 0.4));
    this.lampFixtureRoot.visible = fade > 0.01;
    if (this.lampFixtureRoot.visible) {
      this.setLampFixtureOpacity(fade);
    }
    this.renderer.render(this.scene, this.camera);
  }

  public dispose(): void {
    this.disposeLighting();
    this.disposeGroup(this.roomRoot);
    this.disposeGroup(this.lampFixtureRoot);
    this.disposeGroup(this.tableRoot);
    this.disposeGroup(this.pocketMarkersRoot);
    this.clearBalls();
    this.dustMotesMesh.geometry.dispose();
    (this.dustMotesMesh.material as THREE.Material).dispose();
    for (const set of this.feltTextureCache.values()) {
      set.map.dispose();
      set.normalMap.dispose();
      set.roughnessMap.dispose();
      set.bedAoMap.dispose();
      set.bedPatinaMap.dispose();
    }
    this.feltTextureCache.clear();
    for (const rt of this.sceneEnvCache.values()) rt.dispose();
    this.sceneEnvCache.clear();
    for (const rt of this.fallbackVenueEnvs.values()) rt.dispose();
    this.fallbackVenueEnvs.clear();
    this.sharedPmrem.dispose();
  }
}
