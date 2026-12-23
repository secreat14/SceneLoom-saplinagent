// 镜头 concept-4（c8–c10）：像素墙：小方格亮是 1、不亮是 0；屏幕上的声音波形记成一串数字
// 这个镜头目前没有只属于它的画面元素，画面全部由外壳（../index.js）提供（八位开关、字母牌、像素墙、屏幕、规则牌都跨镜头）。
// 要给这个镜头加东西：在 build 里创建、加进 ctx.scene（这个镜头的组），在 update(t) 里按时间设置。
export const shot = { id: 'concept-4', lines: ['c8', 'c9', 'c10'] };

export function build() {
  return { update() {} };
}
