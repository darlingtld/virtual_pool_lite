import * as THREE from 'three';
import type { CueModelId } from '../types/game';
import { disposeCueMeshes, populateCueModelPivot } from '../render/CueStickMesh';

export type CuePreviewFocus = 'full' | 'tip' | 'butt';

/**
 * Self-contained disposable Three.js 3D Cue Showcase stage for the Cue Rack modal.
 * Strictly cancels RAF, detaches listeners, and disposes WebGL resources on dispose().
 */
export class CuePreviewStage {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly cueGroup = new THREE.Group();
  private readonly cuePivot = new THREE.Group();

  private rotY = 0.3;
  private dragging = false;
  private lastClientX = 0;
  private focus: CuePreviewFocus = 'full';
  private rafId = 0;
  private disposed = false;

  private readonly onMouseDown: (e: MouseEvent) => void;
  private readonly onMouseMove: (e: MouseEvent) => void;
  private readonly onMouseUp: () => void;

  constructor(container: HTMLElement) {
    const w = Math.max(280, container.clientWidth || 500);
    const h = Math.max(180, container.clientHeight || 215);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.24;

    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(34, w / h, 0.02, 10);
    this.scene.add(new THREE.HemisphereLight(0xfff4e0, 0x241a12, 1.12));

    const key = new THREE.DirectionalLight(0xfff7ea, 2.15);
    key.position.set(1.2, 2.0, 2.4);
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0x9ec6ff, 0.85);
    rim.position.set(-1.8, -0.6, -1.6);
    this.scene.add(rim);

    this.cueGroup.add(this.cuePivot);
    this.scene.add(this.cueGroup);

    this.onMouseDown = (e: MouseEvent) => {
      this.dragging = true;
      this.lastClientX = e.clientX;
    };
    this.onMouseMove = (e: MouseEvent) => {
      if (!this.dragging) return;
      this.rotY += (e.clientX - this.lastClientX) * 0.012;
      this.lastClientX = e.clientX;
    };
    this.onMouseUp = () => {
      this.dragging = false;
    };

    this.renderer.domElement.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mouseup', this.onMouseUp);

    const tick = (): void => {
      if (this.disposed) return;
      this.rafId = requestAnimationFrame(tick);
      if (!this.dragging) this.rotY += 0.008;

      this.cueGroup.rotation.x = 0.07;
      this.cueGroup.rotation.y = Math.sin(this.rotY * 0.45) * 0.14;
      this.cuePivot.rotation.x = this.rotY;

      if (this.focus === 'full') {
        this.camera.position.set(0, 0.04, 1.48);
        this.camera.lookAt(0, 0, 0);
      } else if (this.focus === 'tip') {
        this.camera.position.set(0.56, 0.025, 0.42);
        this.camera.lookAt(0.56, 0, 0);
      } else {
        this.camera.position.set(-0.42, 0.03, 0.56);
        this.camera.lookAt(-0.42, 0, 0);
      }
      this.renderer.render(this.scene, this.camera);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public setCueModel(modelId: CueModelId): void {
    if (this.disposed) return;
    populateCueModelPivot(this.cuePivot, modelId, {
      radiusScale: 1.55,
      centered: true,
      castShadow: false,
    });
  }

  public setFocus(focus: CuePreviewFocus): void {
    this.focus = focus;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.renderer.domElement.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mouseup', this.onMouseUp);
    disposeCueMeshes(this.cuePivot);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
