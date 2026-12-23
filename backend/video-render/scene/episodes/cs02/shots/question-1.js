// 镜头 question-1（q1–q3）：孩子提问“文字、图片、音乐，怎么存下来？”，机器人说只认识 0 和 1
// 这个镜头目前没有只属于它的画面元素，画面全部由外壳（../index.js）提供（提问气泡在 q5 还要再出现，所以放外壳）。
// 要给这个镜头加东西：在 build 里创建、加进 ctx.scene（这个镜头的组），在 update(t) 里按时间设置。
export const shot = { id: 'question-1', lines: ['q1', 'q2', 'q3'] };

export function build() {
  return { update() {} };
}
