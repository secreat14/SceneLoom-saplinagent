// 鼓点表：画面（镜头文件）和配乐（music.mjs）共用。128 BPM，bt(小节, 拍) 是那一拍的秒数。
// 改节奏时同时改脚本里各句的 hold：外壳会核对每个镜头的起点和这里的小节是否一致。
export const BEATS = (() => {
  const BPM = 128, B = 60 / BPM, BAR = 4 * B;
  const bt = (bar, beat = 1) => ((bar - 1) * 4 + (beat - 1)) * B;
  const DUR = bt(22, 1) + 1.6;

  // 每小节的段落类型，决定鼓组
  // intro: 半速心跳；roll: 军鼓滚奏；full: 全套；build: 上冲；break: 收；drop: 高潮；calm: 收一点；end: 只余音
  const SECTION = {
    1: 'intro', 2: 'intro', 3: 'intro', 4: 'roll',
    5: 'full', 6: 'full', 7: 'full', 8: 'full',
    9: 'build', 10: 'full16', 11: 'full16', 12: 'full16',
    13: 'break', 14: 'build2', 15: 'drop', 16: 'drop',
    17: 'calm', 18: 'calm', 19: 'full', 20: 'full', 21: 'end'
  };

  const kicks = [];
  for (let bar = 1; bar <= 21; bar++) {
    const s = SECTION[bar];
    const add = (beat) => kicks.push(bt(bar, beat));
    if (s === 'intro') { add(1); add(3); }
    else if (s === 'roll') { add(1); }
    else if (s === 'full' || s === 'full16' || s === 'drop') { [1, 2, 3, 4].forEach(add); if (s === 'drop') add(4.5); }
    else if (s === 'build') { add(1); }
    else if (s === 'break') { [1, 2, 3, 4].forEach(add); }
    else if (s === 'build2') { [1, 1.5, 2, 2.5, 3, 3.25, 3.5, 3.75, 4].forEach(add); }
    else if (s === 'calm') { add(1); add(3); }
    else if (s === 'end') { add(1); }
  }

  // 冲击点：big=大冲击（白闪、强震屏）；tint=闪光颜色
  const hits = [
    { t: bt(2, 1), big: false }, { t: bt(2, 3), big: false }, { t: bt(3, 1), big: false },
    { t: bt(4, 1), big: true, tint: 'red' },
    { t: bt(5, 1), big: true, tint: 'green' }, { t: bt(6, 1), big: false },
    { t: bt(7, 1), big: false }, { t: bt(7, 3), big: false }, { t: bt(8, 1), big: false }, { t: bt(8, 3), big: false },
    { t: bt(9, 1), big: true }, { t: bt(9, 3), big: false },
    { t: bt(10, 1), big: true, tint: 'green' }, { t: bt(11, 1), big: false },
    { t: bt(13, 1), big: true, tint: 'red' },
    { t: bt(15, 1), big: true, tint: 'violet' }, { t: bt(16, 1), big: false }, { t: bt(16, 3), big: false },
    { t: bt(17, 1), big: true }, { t: bt(17, 3), big: false, metal: true },
    { t: bt(19, 1), big: true, tint: 'green' }, { t: bt(20, 1), big: false },
    { t: bt(21, 1), big: true, tint: 'green', final: true }
  ];

  // 静音拍（画面配合变暗）
  const silences = [[bt(4, 4), bt(5, 1)], [bt(14, 4.5), bt(15, 1)]];

  return { BPM, B, BAR, bt, DUR, SECTION, kicks, hits, silences };
})();
