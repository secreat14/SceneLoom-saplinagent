// 镜头 example-1（e1–e2）：寄一张照片给朋友：照片切成 1–4 号小包，每个包贴着编号
// 这个镜头目前没有只属于它的画面元素，画面全部由外壳（../index.js）提供（电脑、路由器、服务器和小包在概念段和例子段都用，所以放外壳）。
// 要给这个镜头加东西：在 build 里创建、加进 ctx.scene（这个镜头的组），在 update(t) 里按时间设置。
export const shot = { id: 'example-1', lines: ['e1', 'e2'] };

export function build() {
  return { update() {} };
}
