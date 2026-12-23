// 镜头 misconception-2（m3–m6）：你没说的事它不会替你想到；它不是听得懂，它是照着做
// 这个镜头目前没有只属于它的画面元素，画面全部由外壳（../index.js）提供（规则牌从 m2 留到误解段结束，跨镜头）。
// 要给这个镜头加东西：在 build 里创建、加进 ctx.scene（这个镜头的组），在 update(t) 里按时间设置。
export const shot = { id: 'misconception-2', lines: ['m3', 'm4', 'm5', 'm6'] };

export function build() {
  return { update() {} };
}
