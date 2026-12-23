// 镜头 example-3（e5–e6）：突然停电，桌上的草稿本没了；书包里的作文本还在
// 这个镜头目前没有只属于它的画面元素，画面全部由外壳（../index.js）提供（工作台断电、草稿本消失、书包和作文本都由外壳控制）。
// 要给这个镜头加东西：在 build 里创建、加进 ctx.scene（这个镜头的组），在 update(t) 里按时间设置。
export const shot = { id: 'example-3', lines: ['e5', 'e6'] };

export function build() {
  return { update() {} };
}
