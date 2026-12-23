// 两位主角：全季同一对角色，开场站位与挥手动作固定。
import { makeAssets } from '../assets/index.js';
import { pop, span } from '../engine/anim.js';

/** 片头时两位主角的站位（x, y, z, 朝向） */
export const INTRO_MARK = { kid: [-5.5, 0, 0.9, 0.45], robot: [5.5, 0, 0.8, -0.45] };

export function createHosts(scene) {
  const { robot, kid } = makeAssets(['robot', 'kid']);
  scene.add(kid.group, robot.group);
  return { robot, kid };
}

/** 入场：孩子先出现，机器人随后 */
export function hostsEntrance(t) {
  return { kid: pop(t, 0.35, 0.5), robot: pop(t, 0.55, 0.5) };
}

/** 片头挥手（进入"问题"段后 0.3 秒内淡出） */
export function introPose(t, tQuestion) {
  const w = span(t, -1, tQuestion, 0.01, 0.3);
  return {
    kid: { armR: w * (2.5 + 0.3 * Math.sin(t * 9)) },
    robot: { armR: w * (2.5 + 0.3 * Math.sin(t * 9 + 1)) }
  };
}
