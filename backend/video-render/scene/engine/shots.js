// 镜头文件：一集 = 外壳（跨镜头的角色、机位、道具）+ 每个镜头一个文件（只在这个镜头里出现的画面元素）。
// 每个镜头文件导出 shot = { id, lines } 和 build(ctx) → { update(t) }。
// 外壳为每个镜头建一个组；镜头的东西只放进自己的组，组只在镜头时间窗（前后各留 margin 秒）内可见，
// 所以改一个镜头文件只会影响这个镜头（和前后相邻镜头的交界处）。
// 时间窗规则与分镜服务一致：第一个镜头从 0 开始（含片头），每段第一个镜头从段落开始，
// 其余镜头从第一句开始；镜头结束于下一个镜头开始，最后一个镜头结束于片尾。按帧取整。
import * as THREE from 'three';

export function shotWindows(timeline, shots) {
  const fps = timeline.fps;
  const frame = (s) => Math.round(s * fps) / fps;
  const segOf = (t) => timeline.segments.reduce((a, s, i) => (t >= s.start - 1e-6 ? i : a), 0);
  const first = shots.map((s) => timeline.lines[s.lines[0]]?.start ?? null);
  const starts = shots.map((s, i) => {
    if (i === 0) return 0;
    if (first[i] == null) return null;
    const seg = segOf(first[i]);
    if (first[i - 1] != null && segOf(first[i - 1]) !== seg) return timeline.segments[seg].start;
    return first[i];
  });
  return shots.map((s, i) => {
    const t0 = starts[i] ?? 0;
    const t1 = i + 1 < shots.length ? starts[i + 1] ?? timeline.duration : timeline.duration;
    return { id: s.id, t0: frame(t0), t1: i + 1 < shots.length ? frame(t1) : timeline.duration };
  });
}

/** mods：镜头文件模块（按分镜顺序）。返回 build(id, ctx) 和 update(t) */
export function createShots(scene, timeline, mods, margin = 0.5) {
  const wins = shotWindows(timeline, mods.map((m) => m.shot));
  const items = mods.map((m, i) => {
    const group = new THREE.Group();
    group.name = 'shot:' + m.shot.id;
    scene.add(group);
    return { id: m.shot.id, mod: m, group, win: wins[i], built: null };
  });
  const byId = Object.fromEntries(items.map((it) => [it.id, it]));
  /** 在外壳里原来创建这些元素的位置调用，保持场景顺序不变 */
  function build(id, ctx) {
    const it = byId[id];
    if (!it) throw new Error('没有这个镜头文件：' + id);
    if (!it.built) it.built = it.mod.build({ ...ctx, scene: it.group, window: it.win }) || {};
    return it.built;
  }
  /** 还没有显式创建的镜头（通常是空镜头）在这里统一创建 */
  function rest(ctx) { for (const it of items) build(it.id, ctx); }
  function update(t) {
    for (const it of items) {
      it.group.visible = t >= it.win.t0 - margin && t <= it.win.t1 + margin;
      if (it.group.visible) it.built?.update?.(t);
    }
  }
  return { build, rest, update, windows: wins };
}
