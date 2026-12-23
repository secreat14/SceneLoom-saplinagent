// 镜头 example-1（e1–e3）：八个开关每拨一次换一个字母，最后拨成 01000001 = A
// 这个镜头目前没有只属于它的画面元素，画面全部由外壳（../index.js）提供（八位开关、字母牌、像素墙、屏幕、规则牌都跨镜头）。
// 要给这个镜头加东西：在 build 里创建、加进 ctx.scene（这个镜头的组），在 update(t) 里按时间设置。
export const shot = { id: 'example-1', lines: ['e1', 'e2', 'e3'] };

export function build() {
  return { update() {} };
}
