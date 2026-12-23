// 镜头 concept-4（c10–c11）：三种输出各跳一下，再把输入→处理→输出串一遍
// 这个镜头目前没有只属于它的画面元素，画面全部由外壳（../index.js）提供。
// 要给这个镜头加东西：在 build 里创建、加进 ctx.scene（这个镜头的组），在 update(t) 里按时间设置。
export const shot = { id: 'concept-4', lines: ['c10', 'c11'] };

export function build() {
  return { update() {} };
}
