// 镜头 concept-3（c6–c7）：“文字/图片/声音”三个标签依次弹出，八位开关拨成字母 A
// 这个镜头目前没有只属于它的画面元素，画面全部由外壳（../index.js）提供（八位开关、字母牌、像素墙、屏幕、规则牌都跨镜头）。
// 要给这个镜头加东西：在 build 里创建、加进 ctx.scene（这个镜头的组），在 update(t) 里按时间设置。
export const shot = { id: 'concept-3', lines: ['c6', 'c7'] };

export function build() {
  return { update() {} };
}
