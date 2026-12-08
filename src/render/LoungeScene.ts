import * as THREE from 'three';
import type { BallState, FeltTheme, TableSpec } from '../types/game';
import { buildCushionGeometry } from '../physics/cushionGeometry';
import { SNOOKER_SPOTS } from '../physics/tableSpecs';
import { CUSHION_THICK, getTableRailHeights, WOOD_BORDER } from '../physics/cueClearance';
import {
  createFeltTextures,
  createHardwoodFloorTexture,
  createLoungeEnvironment,
  createPoolBallTexture,
  createSnookerBallTexture,
  createWalnutTexture,
  FELT_PALETTES,
  type FeltTextureSet,
} from './ProceduralTextures';
import { CueStickMesh } from './CueStickMesh';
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

  private readonly walnutTextures: { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture };
  private readonly floorTexture: THREE.CanvasTexture;
  private readonly shadowBlobTexture: THREE.CanvasTexture;
  private feltTextures: FeltTextureSet | null = null;
  private envTexture: THREE.Texture;

  private ballInHandRing: THREE.Mesh;
  private practiceZoneGroup = new THREE.Group();
  private practiceZoneDisc: THREE.Mesh;
  private practiceZoneRing: THREE.Mesh;
  private currentSpec: TableSpec | null = null;
  private currentFeltTheme: FeltTheme = 'tournament_green';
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
    this.scene.background = new THREE.Color(0x18110c);
    this.scene.fog = new THREE.FogExp2(0x18110c, 0.022);

    this.envTexture = createLoungeEnvironment(this.renderer);
    this.scene.environment = this.envTexture;

    this.camera = new THREE.PerspectiveCamera(
      42,
      (container.clientWidth || 1280) / (container.clientHeight || 800),
      0.03,
      30
    );

    this.walnutTextures = createWalnutTexture();
    this.floorTexture = createHardwoodFloorTexture();
    this.shadowBlobTexture = this.createContactShadowTexture();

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

    this.buildLoungeRoom();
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

  private buildLoungeRoom(): void {
    // Classic 9.6m x 7.6m walnut-paneled private billiard room (ample space for 12ft snooker + aim cam)
    const roomW = 9.8;
    const roomD = 7.8;
    const floorY = -0.82;
    const ceilY = 2.75;
    const wallH = ceilY - floorY;

    // Hardwood floor
    const floorGeom = new THREE.PlaneGeometry(roomW, roomD);
    floorGeom.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      map: this.floorTexture,
      roughness: 0.45,
      metalness: 0.05,
    });
    const floor = new THREE.Mesh(floorGeom, floorMat);
    floor.position.y = floorY;
    floor.receiveShadow = true;
    this.roomRoot.add(floor);

    // Subtle Persian-style dark burgundy rug under table
    const rugGeom = new THREE.PlaneGeometry(4.8, 3.0);
    rugGeom.rotateX(-Math.PI / 2);
    const rugMat = new THREE.MeshStandardMaterial({
      color: 0x3b171b,
      roughness: 0.92,
      metalness: 0.0,
    });
    const rug = new THREE.Mesh(rugGeom, rugMat);
    rug.position.y = floorY + 0.004;
    rug.receiveShadow = true;
    this.roomRoot.add(rug);

    // Upper lounge walls (deep warm olive-charcoal) + lower walnut wainscoting
    const upperWallMat = new THREE.MeshStandardMaterial({
      color: 0x1e221e,
      roughness: 0.85,
      metalness: 0.02,
    });
    const wainscotMat = new THREE.MeshStandardMaterial({
      map: this.walnutTextures.map,
      roughnessMap: this.walnutTextures.roughnessMap,
      roughness: 0.48,
      metalness: 0.06,
      color: 0x8c6850,
    });

    const addWall = (w: number, x: number, z: number, rotY: number): void => {
      const upper = new THREE.Mesh(new THREE.PlaneGeometry(w, wallH), upperWallMat);
      upper.position.set(x, floorY + wallH * 0.5, z);
      upper.rotation.y = rotY;
      this.roomRoot.add(upper);

      // Lower wainscot paneling (1.15m tall)
      const panelH = 1.18;
      const wainscot = new THREE.Mesh(new THREE.BoxGeometry(w, panelH, 0.05), wainscotMat);
      wainscot.position.set(x, floorY + panelH * 0.5, z);
      wainscot.rotation.y = rotY;
      this.roomRoot.add(wainscot);

      // Chair rail molding
      const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, 0.09), wainscotMat);
      rail.position.set(x, floorY + panelH + 0.03, z);
      rail.rotation.y = rotY;
      this.roomRoot.add(rail);
    };

    addWall(roomW, 0, -roomD * 0.5, 0);
    addWall(roomW, 0, roomD * 0.5, Math.PI);
    addWall(roomD, -roomW * 0.5, 0, Math.PI / 2);
    addWall(roomD, roomW * 0.5, 0, -Math.PI / 2);

    // Dark timber ceiling
    const ceil = new THREE.Mesh(
      new THREE.PlaneGeometry(roomW, roomD),
      new THREE.MeshStandardMaterial({ color: 0x16110d, roughness: 0.9 })
    );
    ceil.rotation.x = Math.PI / 2;
    ceil.position.y = ceilY;
    this.roomRoot.add(ceil);

    // Wall-mounted walnut cue rack with spare cues on far wall (z = -roomD/2 + 0.08)
    const rackGroup = new THREE.Group();
    rackGroup.position.set(0, 0.55, -roomD * 0.5 + 0.09);
    const rackBack = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.45, 0.04), wainscotMat);
    rackGroup.add(rackBack);
    const spareShaftMat = new THREE.MeshStandardMaterial({ color: 0xd9b884, roughness: 0.35 });
    const spareButtMat = new THREE.MeshStandardMaterial({ color: 0x261611, roughness: 0.28 });
    for (let i = -3; i <= 3; i++) {
      const cx = i * 0.14;
      const butt = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.014, 0.65, 10), spareButtMat);
      butt.position.set(cx, -0.32, 0.05);
      rackGroup.add(butt);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.011, 0.72, 10), spareShaftMat);
      shaft.position.set(cx, 0.34, 0.05);
      rackGroup.add(shaft);
    }
    this.roomRoot.add(rackGroup);

    // Overhead 3-shade brass & emerald glass billiard lamp fixture
    const lampBarY = 1.62;
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xc59a47,
      roughness: 0.24,
      metalness: 0.88,
    });
    const shadeMat = new THREE.MeshPhysicalMaterial({
      color: 0x0e4f2d,
      roughness: 0.18,
      metalness: 0.05,
      clearcoat: 0.8,
      emissive: 0x0a2e19,
      emissiveIntensity: 0.45,
    });
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff3d4 });

    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 2.25, 16), brassMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.y = lampBarY;
    this.lampFixtureRoot.add(bar);

    for (const dx of [-0.75, 0.75]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, ceilY - lampBarY, 10), brassMat);
      rod.position.set(dx, (ceilY + lampBarY) * 0.5, 0);
      this.lampFixtureRoot.add(rod);
    }

    for (const sx of [-0.88, 0, 0.88]) {
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.19, 28, 1, true), shadeMat);
      shade.position.set(sx, lampBarY - 0.11, 0);
      shade.material.side = THREE.DoubleSide;
      this.lampFixtureRoot.add(shade);

      const trim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.009, 10, 28), brassMat);
      trim.rotation.x = Math.PI / 2;
      trim.position.set(sx, lampBarY - 0.205, 0);
      this.lampFixtureRoot.add(trim);

      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 14), bulbMat);
      bulb.position.set(sx, lampBarY - 0.15, 0);
      this.lampFixtureRoot.add(bulb);
    }
  }

  private rebuildLighting(spec: TableSpec, feltTheme: FeltTheme): void {
    while (this.lightingRoot.children.length > 0) {
      this.lightingRoot.remove(this.lightingRoot.children[0]);
    }

    // 1. Felt-tinted ambient bounce fill (gives K66 undersides & ball lower hemispheres natural wool bounce)
    const groundBounceHex =
      feltTheme === 'championship_blue'
        ? 0x163147
        : feltTheme === 'burgundy'
          ? 0x3b161e
          : 0x183c27;
    const hemi = new THREE.HemisphereLight(0xfff0d6, groundBounceHex, 0.74);
    this.lightingRoot.add(hemi);

    // 2. Primary Soft Overhead Key Light fitted tightly to the table bounds
    // Casts ultra-clean, symmetric, soft velvety shadows straight down under rails, balls, and cue stick
    const keyLight = new THREE.DirectionalLight(0xfff5e4, 1.35);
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
    keyLight.shadow.camera.far = 4.2;
    keyLight.shadow.camera.updateProjectionMatrix();

    this.lightingRoot.add(keyLight);
    this.lightingRoot.add(keyLight.target);

    // 3. Three wide diffused overhead billiard pendant lamps scaled to 9ft vs 12ft table length
    const lampSpan = spec.mode === 'snooker' ? 1.15 : 0.82;
    for (const lx of [-lampSpan, 0, lampSpan]) {
      const spot = new THREE.SpotLight(0xfff2dc, 3.2, 8.5, Math.PI * 0.48, 0.88, 1.35);
      spot.position.set(lx, 1.56, 0);
      spot.target.position.set(lx * 0.92, 0, 0);
      this.lightingRoot.add(spot);
      this.lightingRoot.add(spot.target);
    }

    // 4. Soft warm perimeter lounge sconces (illuminates walnut wainscot walls without creating glare on table rails)
    const sconcePositions: Array<[number, number, number]> = [
      [-4.1, 1.35, -3.2],
      [4.1, 1.35, -3.2],
      [-4.1, 1.35, 3.2],
      [4.1, 1.35, 3.2],
    ];
    for (const [sx, sy, sz] of sconcePositions) {
      const sconce = new THREE.PointLight(0xffcb8a, 1.9, 8.5, 1.5);
      sconce.position.set(sx, sy, sz);
      this.lightingRoot.add(sconce);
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

    this.disposeGroup(this.tableRoot);
    this.disposeGroup(this.pocketMarkersRoot);
    this.pocketMarkerMeshes.length = 0;

    if (this.feltTextures) {
      this.feltTextures.map.dispose();
      this.feltTextures.normalMap.dispose();
      this.feltTextures.roughnessMap.dispose();
      this.feltTextures.bedAoMap.dispose();
      this.feltTextures.bedPatinaMap.dispose();
    }
    this.feltTextures = createFeltTextures(feltTheme, spec);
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

    const walnutMat = new THREE.MeshPhysicalMaterial({
      map: this.walnutTextures.map,
      roughnessMap: this.walnutTextures.roughnessMap,
      roughness: 0.42,
      metalness: 0.04,
      clearcoat: 0.38,
      clearcoatRoughness: 0.3,
      envMapIntensity: 0.72,
    });
    const featherStripMat = new THREE.MeshStandardMaterial({
      color: 0x22140d,
      roughness: 0.52,
      metalness: 0.05,
    });

    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xcba04e,
      roughness: 0.22,
      metalness: 0.9,
    });

    const darkBrassMat = new THREE.MeshStandardMaterial({
      color: 0x9b7634,
      roughness: 0.32,
      metalness: 0.86,
    });

    const leatherMat = new THREE.MeshStandardMaterial({
      color: 0x201510,
      roughness: 0.68,
      metalness: 0.04,
    });
    const pocketFacingMat = new THREE.MeshStandardMaterial({
      color: 0x161210,
      roughness: 0.85,
      metalness: 0.02,
    });

    // Depth-shaded matte dark-leather interior gradient for recessed 3D pocket wells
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
    const pocketWellWallMat = new THREE.MeshStandardMaterial({
      map: wellTex,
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

    // 1c. Delicate chalk-dust & playing-lane brushed wear patina
    const patinaGeom = new THREE.PlaneGeometry(length, width);
    patinaGeom.rotateX(-Math.PI / 2);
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

    // 3. Profiled K66 beveled cushion rails with smooth rounded nose and recessed under-nose shadow overhang
    const buildCushionProfile = (segLen: number): THREE.ExtrudeGeometry => {
      const shape = new THREE.Shape();
      shape.moveTo(0.014, 0.0);
      shape.lineTo(0.002, noseY * 0.82);
      shape.quadraticCurveTo(-0.001, noseY * 0.98, 0.004, noseY * 1.04);
      shape.quadraticCurveTo(0.011, railH, 0.02, railH);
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
        // Dark vulcanized rubber pocket facing lining angled 9-ball pocket throat
        const segLen = Math.hypot(seg.bx - seg.ax, seg.bz - seg.az);
        const midX = (seg.ax + seg.bx) * 0.5;
        const midZ = (seg.az + seg.bz) * 0.5;
        const faceGeom = new THREE.BoxGeometry(0.008, railH * 0.96, segLen * 0.85);
        const face = new THREE.Mesh(faceGeom, pocketFacingMat);
        face.position.set(midX - seg.nx * 0.004, railH * 0.48, midZ - seg.nz * 0.004);
        face.rotation.y = Math.atan2(seg.nz, -seg.nx);
        face.castShadow = true;
        this.tableRoot.add(face);
      }
    }

    // 4. Sculpted K66-profiled jaw knuckles (revolved Lathe matching exact rail cross-section!)
    const jawLathePts = [
      new THREE.Vector2(Math.max(0.003, jawRadius - 0.013), 0.0),
      new THREE.Vector2(jawRadius - 0.002, noseY * 0.82),
      new THREE.Vector2(jawRadius, noseY * 0.98),
      new THREE.Vector2(Math.max(0.003, jawRadius - 0.004), railH * 0.96),
      new THREE.Vector2(Math.max(0.002, jawRadius - 0.009), railH),
      new THREE.Vector2(0.0005, railH),
    ];
    const jawLatheGeom = new THREE.LatheGeometry(jawLathePts, 24);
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
      const outAngle = Math.atan2(p.dropZ - p.z, p.dropX - p.x);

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

      // Matte dark-leather upper throat liner seamlessly wrapping behind the pocket rim up to the hood
      const linerArc = p.kind === 'corner' ? Math.PI * 1.38 : Math.PI * 1.15;
      const linerGeom = new THREE.CylinderGeometry(
        p.dropRadius * 1.07,
        p.dropRadius * 1.04,
        railTopY + 0.012,
        24,
        1,
        true,
        0,
        linerArc
      );
      const liner = new THREE.Mesh(linerGeom, leatherMat);
      liner.material.side = THREE.DoubleSide;
      liner.rotation.y = Math.PI * 0.5 - outAngle - linerArc * 0.5;
      liner.position.set(p.dropX, (railTopY - 0.004) * 0.5, p.dropZ);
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
      const plateArc = p.kind === 'corner' ? Math.PI * 1.28 : Math.PI * 1.04;
      const plateInnerR = p.dropRadius * 1.05;
      const distToOuterEdge =
        p.kind === 'side'
          ? Math.max(plateInnerR + 0.018, outerHalfW - Math.abs(p.dropZ) + 0.006)
          : Math.max(
              plateInnerR + 0.024,
              Math.hypot(outerHalfL - Math.abs(p.dropX), outerHalfW - Math.abs(p.dropZ)) * 0.96
            );
      const plateOuterR = Math.min(plateInnerR + 0.056, distToOuterEdge);
      const plateShape = new THREE.Shape();
      plateShape.absarc(0, 0, plateOuterR, -plateArc * 0.5, plateArc * 0.5, false);
      plateShape.absarc(0, 0, plateInnerR, plateArc * 0.5, -plateArc * 0.5, true);
      plateShape.closePath();

      const plateGeom = new THREE.ExtrudeGeometry(plateShape, {
        depth: 0.014,
        bevelEnabled: true,
        bevelThickness: 0.003,
        bevelSize: 0.0025,
        bevelSegments: 2,
        curveSegments: 24,
      });
      plateGeom.rotateX(Math.PI / 2);
      const plate = new THREE.Mesh(plateGeom, brassMat);
      plate.rotation.y = -outAngle;
      plate.position.set(p.dropX, railTopY + 0.003, p.dropZ);
      plate.castShadow = false;
      plate.receiveShadow = true;
      this.tableRoot.add(plate);

      // Stitched dark espresso leather pocket hood wrapping cleanly around the inner brass rim
      const hoodArc = p.kind === 'corner' ? Math.PI * 1.2 : Math.PI * 0.96;
      const hoodGeom = new THREE.TorusGeometry(p.dropRadius * 1.1, 0.013, 14, 28, hoodArc);
      hoodGeom.rotateX(Math.PI / 2);
      const hood = new THREE.Mesh(hoodGeom, leatherMat);
      hood.rotation.y = -(outAngle - hoodArc * 0.5);
      hood.position.set(p.dropX, railTopY + 0.004, p.dropZ);
      hood.castShadow = false;
      this.tableRoot.add(hood);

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
    const apron = new THREE.Mesh(
      new THREE.BoxGeometry(outerHalfL * 1.94, 0.2, outerHalfW * 1.9),
      walnutMat
    );
    apron.position.y = -0.15;
    apron.castShadow = true;
    apron.receiveShadow = true;
    this.tableRoot.add(apron);

    const trimBand = new THREE.Mesh(
      new THREE.BoxGeometry(outerHalfL * 1.948, 0.008, outerHalfW * 1.908),
      darkBrassMat
    );
    trimBand.position.y = -0.072;
    this.tableRoot.add(trimBand);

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

    // Reset ball meshes so radii match new spec (57.15mm vs 52.50mm)
    this.clearBalls();
    this.ballInHandRing.scale.setScalar(ballRadius / 0.028575);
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
      if (shadow) shadow.visible = visible && b.y > R * 0.55;

      if (visible) {
        mesh.position.set(b.x, b.y, b.z);
        mesh.quaternion.set(b.qx, b.qy, b.qz, b.qw);
        if (shadow && b.y > R * 0.55) {
          shadow.position.set(b.x, 0.0009, b.z);
          const heightFactor = Math.max(0.3, 1 - Math.abs(b.y - R) * 2.5);
          shadow.scale.setScalar(heightFactor);
        }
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

  public render(): void {
    // Automatically hide overhead hanging lamp fixture whenever camera rises to high/overhead/Ball-in-Hand views
    this.lampFixtureRoot.visible = this.camera.position.y < 1.28;
    this.renderer.render(this.scene, this.camera);
  }
}
