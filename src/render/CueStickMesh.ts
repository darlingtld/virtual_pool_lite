import * as THREE from 'three';

export class CueStickMesh {
  public readonly group = new THREE.Group();
  private readonly stickPivot = new THREE.Group();

  constructor() {
    this.buildStick();
    this.group.add(this.stickPivot);
  }

  private buildStick(): void {
    // Cue lies along -X from tip at x = 0 back to butt at x = -1.46m
    // Using cylinders rotated around Z by PI/2 so +Y aligns with -X
    const tipMat = new THREE.MeshStandardMaterial({
      color: 0x2a699e, // Master blue chalked leather tip
      roughness: 0.85,
      metalness: 0.02,
    });
    const ferruleMat = new THREE.MeshStandardMaterial({
      color: 0xf4efe2,
      roughness: 0.28,
      metalness: 0.05,
    });
    const mapleMat = new THREE.MeshStandardMaterial({
      color: 0xe2c391,
      roughness: 0.32,
      metalness: 0.04,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xc89d4c,
      roughness: 0.25,
      metalness: 0.85,
    });
    const ebonyMat = new THREE.MeshStandardMaterial({
      color: 0x231713,
      roughness: 0.22,
      metalness: 0.08,
    });
    const wrapMat = new THREE.MeshStandardMaterial({
      color: 0x181514,
      roughness: 0.72,
      metalness: 0.04,
    });

    const addPart = (
      rFront: number,
      rBack: number,
      len: number,
      startX: number,
      mat: THREE.Material
    ): void => {
      // Cylinder +Y = front, -Y = back; rotating Z by -PI/2 maps +Y to +X
      const geom = new THREE.CylinderGeometry(rFront, rBack, len, 20);
      geom.rotateZ(-Math.PI / 2);
      const mesh = new THREE.Mesh(geom, mat);
      mesh.position.x = startX - len * 0.5;
      mesh.castShadow = true;
      this.stickPivot.add(mesh);
    };

    let x = 0;
    addPart(0.0056, 0.0061, 0.007, x, tipMat); // leather tip
    x -= 0.007;
    addPart(0.0061, 0.0063, 0.022, x, ferruleMat); // ivory ferrule
    x -= 0.022;
    addPart(0.0063, 0.0104, 0.71, x, mapleMat); // hard rock maple shaft
    x -= 0.71;
    addPart(0.0104, 0.0108, 0.016, x, brassMat); // brass joint collar
    x -= 0.016;
    addPart(0.0108, 0.0132, 0.26, x, ebonyMat); // ebony forearm
    x -= 0.26;
    addPart(0.0132, 0.0148, 0.30, x, wrapMat); // Irish linen grip wrap
    x -= 0.3;
    addPart(0.0148, 0.0156, 0.12, x, ebonyMat); // butt sleeve
    x -= 0.12;
    addPart(0.0156, 0.0152, 0.014, x, brassMat); // butt ring
    x -= 0.014;
    addPart(0.0152, 0.0135, 0.02, x, wrapMat); // rubber bumper
  }

  public updatePose(params: {
    visible: boolean;
    ballX: number;
    ballY: number;
    ballZ: number;
    ballRadius: number;
    yaw: number;
    elevationDeg: number;
    tipX: number;
    tipY: number;
    pullback: number;
  }): void {
    this.group.visible = params.visible;
    if (!params.visible) return;

    const R = params.ballRadius;
    const clampedTipX = Math.max(-0.82, Math.min(0.82, params.tipX));
    const clampedTipY = Math.max(-0.82, Math.min(0.82, params.tipY));

    // Shot frame: f = (cos yaw, 0, sin yaw), r = (-sin yaw, 0, cos yaw)
    const fx = Math.cos(params.yaw);
    const fz = Math.sin(params.yaw);
    const rx = -fz;
    const rz = fx;

    const elevRad = (Math.max(2, Math.min(78, params.elevationDeg)) * Math.PI) / 180;
    const clearance = R + 0.014 + params.pullback;

    // Tip world target just behind the cue ball contact point, offset by (tipX, tipY)
    const contactX = params.ballX + rx * (clampedTipX * R);
    const contactY = params.ballY + clampedTipY * R;
    const contactZ = params.ballZ + rz * (clampedTipX * R);

    // Pull tip back along elevated cue line
    const backH = clearance * Math.cos(elevRad);
    const backV = clearance * Math.sin(elevRad);

    this.group.position.set(
      contactX - fx * backH,
      contactY + backV,
      contactZ - fz * backH
    );

    // Orient stickPivot: local +X points along f = (cos yaw, 0, sin yaw), tilted down by elevRad
    // In Three.js Y-up, rotating around Y by -yaw turns +X to (cos yaw, 0, sin yaw)
    this.group.rotation.set(0, -params.yaw, 0);
    // Rotating around local Z by -elevRad raises the -X butt end upward (+Y)
    this.stickPivot.rotation.set(0, 0, -elevRad);
  }
}
