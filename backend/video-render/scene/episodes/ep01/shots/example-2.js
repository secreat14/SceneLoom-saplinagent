// 镜头 example-2（e4–e6）：屏幕上的光点排队拼成“字”，再跟一遍三步，话筒和音箱的例子
// 这个镜头目前没有只属于它的画面元素，画面全部由外壳（../index.js）提供。
// 要给这个镜头加东西：在 build 里创建、加进 ctx.scene（这个镜头的组），在 update(t) 里按时间设置。
export const shot = { id: 'example-2', lines: ['e4', 'e5', 'e6'] };

export function build() {
  return { update() {} };
}
