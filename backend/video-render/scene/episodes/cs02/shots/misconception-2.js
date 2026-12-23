// 镜头 misconception-2（m3–m6）：规则牌“存下来的，只是一串 0 和 1”；屏幕上的 0 和 1 变回文字和图片
// 这个镜头目前没有只属于它的画面元素，画面全部由外壳（../index.js）提供（八位开关、字母牌、像素墙、屏幕、规则牌都跨镜头）。
// 要给这个镜头加东西：在 build 里创建、加进 ctx.scene（这个镜头的组），在 update(t) 里按时间设置。
export const shot = { id: 'misconception-2', lines: ['m3', 'm4', 'm5', 'm6'] };

export function build() {
  return { update() {} };
}
