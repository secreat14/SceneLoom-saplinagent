// 镜头 concept-3（c5–c6）：第三把锁，是不乱点链接；陌生的链接、陌生的二维码，不要随便扫
// 这个镜头目前没有只属于它的画面元素，画面全部由外壳（../index.js）提供（三把锁、名字标签、手机都跨镜头）。
// 要给这个镜头加东西：在 build 里创建、加进 ctx.scene（这个镜头的组），在 update(t) 里按时间设置。
export const shot = { id: 'concept-3', lines: ['c5', 'c6'] };

export function build() {
  return { update() {} };
}
