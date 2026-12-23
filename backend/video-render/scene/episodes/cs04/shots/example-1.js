// 镜头 example-1（e1–e2）：写作文：先把作文本从书包里拿出来，放到桌子上
// 这个镜头目前没有只属于它的画面元素，画面全部由外壳（../index.js）提供（工作台、书包、作文本都跨镜头）。
// 要给这个镜头加东西：在 build 里创建、加进 ctx.scene（这个镜头的组），在 update(t) 里按时间设置。
export const shot = { id: 'example-1', lines: ['e1', 'e2'] };

export function build() {
  return { update() {} };
}
