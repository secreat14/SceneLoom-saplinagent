// 镜头 concept-5（c10–c11）：正在做的放工作台，想留住的存进仓库——这就是分工
// 这个镜头目前没有只属于它的画面元素，画面全部由外壳（../index.js）提供（“正在做的 → 工作台”“想留住的 → 仓库”两个标签一直留到概念段结束，跨 concept-5 和 concept-6）。
// 要给这个镜头加东西：在 build 里创建、加进 ctx.scene（这个镜头的组），在 update(t) 里按时间设置。
export const shot = { id: 'concept-5', lines: ['c10', 'c11'] };

export function build() {
  return { update() {} };
}
