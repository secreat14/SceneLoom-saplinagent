// 镜头 example-1（e1–e4）：用两个开关做加法：0 + 0 = 0，0 + 1 = 1，1 + 1 = 10
// 这个镜头目前没有只属于它的画面元素，画面全部由外壳（../index.js）提供（两位开关和算式牌概念段也用，所以放外壳）。
// 要给这个镜头加东西：在 build 里创建、加进 ctx.scene（这个镜头的组），在 update(t) 里按时间设置。
export const shot = { id: 'example-1', lines: ['e1', 'e2', 'e3', 'e4'] };

export function build() {
  return { update() {} };
}
