// 镜头 summary-1（s1–s3）：“带走一句话”卡片和三步小标签
// 这个镜头目前没有只属于它的画面元素，画面全部由外壳（../index.js）提供。
// 要给这个镜头加东西：在 build 里创建、加进 ctx.scene（这个镜头的组），在 update(t) 里按时间设置。
export const shot = { id: 'summary-1', lines: ['s1', 's2', 's3'] };

export function build() {
  return { update() {} };
}
