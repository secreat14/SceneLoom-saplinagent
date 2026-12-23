// 镜头 example-2（e3–e4）：小包走两条路，两个先到、两个后到
// 这个镜头目前没有只属于它的画面元素，画面全部由外壳（../index.js）提供（电脑、路由器、服务器和小包在概念段和例子段都用，所以放外壳）。
// 要给这个镜头加东西：在 build 里创建、加进 ctx.scene（这个镜头的组），在 update(t) 里按时间设置。
export const shot = { id: 'example-2', lines: ['e3', 'e4'] };

export function build() {
  return { update() {} };
}
