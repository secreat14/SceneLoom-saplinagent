// 镜头 concept-2（c4–c6）：芯片亮起，加一加、比一比、选一选时芯片跳动
// 这个镜头目前没有只属于它的画面元素，画面全部由外壳（../index.js）提供。
// 要给这个镜头加东西：在 build 里创建、加进 ctx.scene（这个镜头的组），在 update(t) 里按时间设置。
export const shot = { id: 'concept-2', lines: ['c4', 'c5', 'c6'] };

export function build() {
  return { update() {} };
}
