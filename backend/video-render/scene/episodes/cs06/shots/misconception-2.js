// 镜头 misconception-2（m3–m4）：有的包晚到、要重送，等一小会儿很正常
// 这个镜头目前没有只属于它的画面元素，画面全部由外壳（../index.js）提供（规则牌从 m2 一直留到 m11，所以放外壳）。
// 要给这个镜头加东西：在 build 里创建、加进 ctx.scene（这个镜头的组），在 update(t) 里按时间设置。
export const shot = { id: 'misconception-2', lines: ['m3', 'm4'] };

export function build() {
  return { update() {} };
}
