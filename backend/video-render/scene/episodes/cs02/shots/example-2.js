// 镜头 example-2（e4–e7）：8×8 像素墙拼出笑脸、再换成爱心，最后回到开关换字母
// 这个镜头目前没有只属于它的画面元素，画面全部由外壳（../index.js）提供（八位开关、字母牌、像素墙、屏幕、规则牌都跨镜头）。
// 要给这个镜头加东西：在 build 里创建、加进 ctx.scene（这个镜头的组），在 update(t) 里按时间设置。
export const shot = { id: 'example-2', lines: ['e4', 'e5', 'e6', 'e7'] };

export function build() {
  return { update() {} };
}
