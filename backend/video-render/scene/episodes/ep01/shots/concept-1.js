// 镜头 concept-1（c1–c3）：输入/处理/输出三个标签，话筒、摄像头、键盘依次亮起，信息流入芯片
// 这个镜头目前没有只属于它的画面元素，画面全部由外壳（../index.js）提供。
// 要给这个镜头加东西：在 build 里创建、加进 ctx.scene（这个镜头的组），在 update(t) 里按时间设置。
export const shot = { id: 'concept-1', lines: ['c1', 'c2', 'c3'] };

export function build() {
  return { update() {} };
}
