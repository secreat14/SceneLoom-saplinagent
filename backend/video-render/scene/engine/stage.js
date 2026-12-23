// 舞台：渲染器、背景、灯光、相机、展台。全季共用同一套。
import * as THREE from 'three';
import { RENDER, PALETTE, CAMERA, LIGHT, BASE_ASPECT, PORTRAIT_CAMERA } from '../style/tokens.js';
import { M, roundedRectShape } from './build.js';

function gradientTexture(top, bottom) {
  const c = document.createElement('canvas');
  c.width = 8; c.height = 512;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 8, 512);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPlatform(w = 20, d = 9.5, h = 0.5, r = 3.2) {
  const geo = new THREE.ExtrudeGeometry(roundedRectShape(w, d, r), {
    depth: h, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.1, bevelSegments: 5, curveSegments: 32
  });
  geo.rotateX(-Math.PI / 2);          // 挤出方向 +z → +y
  geo.translate(0, -(h + 0.1), 0);    // 顶面落在 y = 0
  return new THREE.Mesh(geo, M(PALETTE.floor));
}

// 背景里几块很淡的积木形状：给画面一点层次，全季共用、位置固定
function createDecor() {
  const g = new THREE.Group();
  const items = [
    { x: -9.5, y: 5.2, z: -9.5, r: 1.5, color: PALETTE.white, o: 0.55, kind: 'circle' },
    { x: -4.2, y: 7.4, z: -10, r: 0.9, color: PALETTE.orange, o: 0.12, kind: 'circle' },
    { x: 1.6, y: 6.7, z: -9.5, r: 1.2, color: PALETTE.white, o: 0.5, kind: 'round' },
    { x: 6.4, y: 4.9, z: -10, r: 0.8, color: PALETTE.teal, o: 0.12, kind: 'round' },
    { x: 10.2, y: 6.8, z: -9.5, r: 1.7, color: PALETTE.white, o: 0.5, kind: 'circle' },
    { x: -11.2, y: 3.6, z: -9.5, r: 0.6, color: PALETTE.yellow, o: 0.28, kind: 'circle' },
    { x: 8.4, y: 3.0, z: -9.5, r: 0.7, color: PALETTE.pink, o: 0.16, kind: 'round' }
  ];
  const parts = items.map((it, i) => {
    const geo = it.kind === 'circle' ? new THREE.CircleGeometry(it.r, 48) : new THREE.ShapeGeometry(roundedRectShape(it.r * 2, it.r * 2, it.r * 0.4), 12);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: it.color, transparent: true, opacity: it.o, depthWrite: false }));
    m.position.set(it.x, it.y, it.z);
    if (it.kind === 'round') m.rotation.z = 0.3 + i;
    g.add(m);
    return { m, it, phase: i * 1.7 };
  });
  return {
    group: g,
    update(t) {
      for (const { m, it, phase } of parts) {
        m.position.x = it.x + Math.sin(t * 0.21 + phase) * 0.28;
        m.position.y = it.y + Math.cos(t * 0.17 + phase) * 0.16;
      }
    }
  };
}

export function createStage({ width = RENDER.width, height = RENDER.height } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;   // 不做色调映射，保证调色板颜色如实输出

  const scene = new THREE.Scene();
  scene.background = gradientTexture(PALETTE.bgTop, PALETTE.bgBottom);

  // 竖屏等窄画幅：保持与 16:9 相同的水平视野（tan(hFov/2) 不变），反算竖直视场角。
  const aspect = width / height;
  const tanBase = Math.tan((CAMERA.fov * Math.PI) / 360);
  const tanV = aspect >= BASE_ASPECT ? tanBase : (tanBase * BASE_ASPECT) / aspect;
  const fov = (Math.atan(tanV) * 360) / Math.PI;
  const camera = new THREE.PerspectiveCamera(fov, aspect, CAMERA.near, CAMERA.far);
  scene.add(camera);

  scene.add(new THREE.HemisphereLight(LIGHT.hemi.sky, LIGHT.hemi.ground, LIGHT.hemi.intensity));
  const key = new THREE.DirectionalLight(LIGHT.key.color, LIGHT.key.intensity);
  key.position.set(...LIGHT.key.position);
  scene.add(key);
  const fill = new THREE.DirectionalLight(LIGHT.fill.color, LIGHT.fill.intensity);
  fill.position.set(...LIGHT.fill.position);
  scene.add(fill);

  const platform = createPlatform();
  scene.add(platform);
  const decor = createDecor();
  scene.add(decor.group);

  // HUD：挂在相机上，永远在画面最上层（集数进度、段落标签）
  const hud = new THREE.Group();
  hud.position.z = -10;
  camera.add(hud);
  // HUD 平面（相机前 10 个单位）上可见区域的半宽、半高，供 HUD 按画面边界定位
  const frame = { halfH: 10 * tanV, halfW: 10 * tanV * aspect, aspect };

  const look = new THREE.Vector3();
  return {
    renderer, scene, camera, hud, platform, width, height, frame,
    // 分集代码给的是横屏机位；竖屏时统一换算成竖屏机位（见 tokens.js 的 PORTRAIT_CAMERA）
    setCamera(pos, target) {
      if (aspect < 1) {
        const { dolly, lift, lookDrop } = PORTRAIT_CAMERA;
        const ty = target[1] - lookDrop;
        camera.position.set(target[0] + (pos[0] - target[0]) * dolly, ty + (pos[1] - target[1]) * dolly + lift, target[2] + (pos[2] - target[2]) * dolly);
        camera.lookAt(look.set(target[0], ty, target[2]));
        return;
      }
      camera.position.set(pos[0], pos[1], pos[2]);
      camera.lookAt(look.set(target[0], target[1], target[2]));
    },
    update(t) { decor.update(t); },
    render() { renderer.render(scene, camera); },
    grab(type = 'image/jpeg', q = 0.95) {
      return new Promise((res) => renderer.domElement.toBlob((b) => {
        const fr = new FileReader();
        fr.onload = () => res(fr.result);
        fr.readAsDataURL(b);
      }, type, q));
    }
  };
}
