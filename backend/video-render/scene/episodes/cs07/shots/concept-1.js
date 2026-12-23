// 镜头 concept-1（c1–c2）：八张照片排成一行，每张标明“猫”“狗”——计算机学习靠的是大量的例子
// 这个镜头目前没有只属于它的画面元素，画面全部由外壳（../index.js）提供（照片卡跨问题、概念、例子三段，标签“猫”“狗”由外壳在 c2 写上）。
// 要给这个镜头加东西：在 build 里创建、加进 ctx.scene（这个镜头的组），在 update(t) 里按时间设置。
export const shot = { id: 'concept-1', lines: ['c1', 'c2'] };

export function build() {
  return { update() {} };
}
