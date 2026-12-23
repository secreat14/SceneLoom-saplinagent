// 镜头 concept-3（c7–c9）：屏幕出现结果，音箱、打印机工作，信息流出芯片
// 这个镜头目前没有只属于它的画面元素，画面全部由外壳（../index.js）提供。
// 要给这个镜头加东西：在 build 里创建、加进 ctx.scene（这个镜头的组），在 update(t) 里按时间设置。
export const shot = { id: 'concept-3', lines: ['c7', 'c8', 'c9'] };

export function build() {
  return { update() {} };
}
