// 镜头 concept-3（c6–c7）：作文本从仓库搬到工作台，做好了再放回仓库
// 这个镜头目前没有只属于它的画面元素，画面全部由外壳（../index.js）提供（工作台、仓库和作文本都跨镜头，作文本在例子段还要用）。
// 要给这个镜头加东西：在 build 里创建、加进 ctx.scene（这个镜头的组），在 update(t) 里按时间设置。
export const shot = { id: 'concept-3', lines: ['c6', 'c7'] };

export function build() {
  return { update() {} };
}
