// 镜头 example-2（e3–e4）：在桌子上一句句写，写完把作文本放回书包
// 这个镜头目前没有只属于它的画面元素，画面全部由外壳（../index.js）提供（工作台、书包、作文本都跨镜头；草稿本从 e3 留到 e5 停电，跨 example-2 和 example-3）。
// 要给这个镜头加东西：在 build 里创建、加进 ctx.scene（这个镜头的组），在 update(t) 里按时间设置。
export const shot = { id: 'example-2', lines: ['e3', 'e4'] };

export function build() {
  return { update() {} };
}
