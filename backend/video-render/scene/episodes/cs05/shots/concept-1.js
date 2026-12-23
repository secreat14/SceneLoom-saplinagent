// 镜头 concept-1（c1–c3）：计算机做事靠一串指令，指令就是一步一步该怎么做；泡一杯茶可以写成四步
// 这个镜头目前没有只属于它的画面元素，画面全部由外壳（../index.js）提供（这三句只有两位主角讲解，步骤卡从 c4 起出现）。
// 要给这个镜头加东西：在 build 里创建、加进 ctx.scene（这个镜头的组），在 update(t) 里按时间设置。
export const shot = { id: 'concept-1', lines: ['c1', 'c2', 'c3'] };

export function build() {
  return { update() {} };
}
