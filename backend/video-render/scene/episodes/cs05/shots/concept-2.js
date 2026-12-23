// 镜头 concept-2（c4–c5）：四张步骤卡依次出现：拿杯子、放茶叶、倒热水、等两分钟
// 这个镜头目前没有只属于它的画面元素，画面全部由外壳（../index.js）提供（步骤卡一直用到例子段末尾，所以放外壳）。
// 要给这个镜头加东西：在 build 里创建、加进 ctx.scene（这个镜头的组），在 update(t) 里按时间设置。
export const shot = { id: 'concept-2', lines: ['c4', 'c5'] };

export function build() {
  return { update() {} };
}
