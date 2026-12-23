// 镜头 example-2（e3–e4）：把第二、三步调换：先倒热水再放茶叶，茶叶浮在水面上泡不开
// 这个镜头目前没有只属于它的画面元素，画面全部由外壳（../index.js）提供（步骤卡换位、茶杯和水壶都跨镜头，所以放外壳）。
// 要给这个镜头加东西：在 build 里创建、加进 ctx.scene（这个镜头的组），在 update(t) 里按时间设置。
export const shot = { id: 'example-2', lines: ['e3', 'e4'] };

export function build() {
  return { update() {} };
}
