// 镜头 question-1（q1–q2）：孩子提问“说一句‘帮我算一下’，它怎么知道要做什么？”——它听得懂我们的话吗？
// 这个镜头目前没有只属于它的画面元素，画面全部由外壳（../index.js）提供（提问气泡在 q4 还要再出现，所以放外壳）。
// 要给这个镜头加东西：在 build 里创建、加进 ctx.scene（这个镜头的组），在 update(t) 里按时间设置。
export const shot = { id: 'question-1', lines: ['q1', 'q2'] };

export function build() {
  return { update() {} };
}
