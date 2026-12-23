// 镜头 example-1（e1–e2）：照着步骤卡做一遍：茶杯、放茶叶、水壶倒热水、等一等，一杯茶泡好了
// 这个镜头目前没有只属于它的画面元素，画面全部由外壳（../index.js）提供（步骤卡、茶杯和水壶贯穿整个例子段，所以放外壳）。
// 要给这个镜头加东西：在 build 里创建、加进 ctx.scene（这个镜头的组），在 update(t) 里按时间设置。
export const shot = { id: 'example-1', lines: ['e1', 'e2'] };

export function build() {
  return { update() {} };
}
