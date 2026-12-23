// 教学视频分集的共享契约：镜头与台词结构、老分集的段落模板、片头时长、帧率、画幅、脚本格式与校验、分集数据目录布局。
// 纯 ESM、无 Node 依赖：后端服务直接 import；渲染场景（scene/style/tokens.js）也从这里重新导出，保证全局唯一。

export const FPS = 30;
export const INTRO_SECONDS = 2.6;   // 片头时长的默认值；一集可以用 script.intro 改（0 = 没有片头）
export const INTRO_MAX = 30;
export const GAP_MAX = 10;          // 句间停顿 script.gap 的上限（秒）
export const introSeconds = (script) => (typeof script?.intro === 'number' ? script.intro : INTRO_SECONDS);

// 片头上的系列名称和本季集数（2026-12-21，TASK-20261221-004）：script.series = { name, total }，name 空着不显示，total 为 0 不画进度点。
// 不写就用画面源码里的默认值（以前的分集都是这样，画面不变）。
export const SERIES_NAME_MAX = 20;
export const SERIES_TOTAL_MAX = 60;

// 角色名（出场角色、说话角色）：素材库里的素材名，或者还没做出来的角色直接写名字（如“老师”），做好后按名字对上素材
export const ACTOR_MAX = 31;
export const isActorName = (s) => typeof s === 'string' && s === s.trim() && s.length >= 1 && s.length <= ACTOR_MAX && !s.startsWith('__') && !/[\u0000-\u001f\u007f"'`<>\\{}]/.test(s);

// 老分集的段落：五段（问题—概念—例子—误解—总结）。新分集不分段，见下面“只有镜头”
export const SEGMENTS = [
  { id: 'question', label: '问题', labelEn: 'Question', role: 'question' },
  { id: 'concept', label: '概念', labelEn: 'Concept', role: 'concept' },
  { id: 'example', label: '例子', labelEn: 'Example', role: 'example' },
  { id: 'misconception', label: '误解', labelEn: 'Misconception', role: 'misconception' },
  { id: 'summary', label: '总结', labelEn: 'Summary', role: 'summary' }
];

// 段落的画面角色：全季共用的机位和 HUD 按角色取，任何模板的段落都要映射到其中一个（2026-12-10）
export const ROLES = ['question', 'concept', 'example', 'misconception', 'summary'];
export const SEGMENT_ID = /^[a-z][a-z0-9-]{0,23}$/;
export const TEMPLATE_ID = /^[a-z][a-z0-9-]{1,39}$/;
export const DEFAULT_TEMPLATE = 'five-part';   // 脚本里没写 template 的都是以前建的五段式分集

// 以前可选的段落模板，只用来读老分集。用自定义模板建的老分集，段落名称和画面角色写在自己的脚本里
const seg = (id, label, labelEn, role) => ({ id, label, labelEn, role });
export const TEMPLATES = {
  'five-part': { id: 'five-part', label: '五段式讲解', labelEn: 'Five-part lesson', builtin: true,
    hint: '先抛问题，再讲概念、举例子、澄清误解，最后总结', hintEn: 'Ask, explain, show an example, clear up a misconception, sum up',
    segments: SEGMENTS.map((s) => ({ ...s })) },
  'explain-practice': { id: 'explain-practice', label: '讲解 + 练习', labelEn: 'Explain and practise', builtin: true,
    hint: '引入后讲方法，再出一道练习让观众暂停作答，然后讲评、小结', hintEn: 'Introduce, teach the method, pose a practice task, review the answer, recap',
    segments: [seg('intro', '引入', 'Intro', 'question'), seg('explain', '讲解', 'Explain', 'concept'), seg('practice', '练习', 'Practice', 'example'), seg('review', '讲评', 'Review', 'misconception'), seg('recap', '小结', 'Recap', 'summary')] },
  experiment: { id: 'experiment', label: '实验演示', labelEn: 'Experiment demo', builtin: true,
    hint: '提出问题和猜想，演示实验过程，解释现象，得出结论', hintEn: 'Pose a question and a guess, run the experiment, explain what happened, conclude',
    segments: [seg('question', '提出问题', 'Question', 'question'), seg('guess', '猜想', 'Hypothesis', 'concept'), seg('experiment', '实验', 'Experiment', 'example'), seg('explain', '解释', 'Explanation', 'misconception'), seg('conclusion', '结论', 'Conclusion', 'summary')] },
  'review-quiz': { id: 'review-quiz', label: '复习小测', labelEn: 'Review and quiz', builtin: true,
    hint: '回顾要点，出几道小测题，逐题讲解，最后总结', hintEn: 'Recall key points, ask quiz questions, explain each answer, sum up',
    segments: [seg('recall', '回顾', 'Recall', 'concept'), seg('quiz', '小测', 'Quiz', 'question'), seg('answers', '讲解', 'Answers', 'example'), seg('summary', '总结', 'Summary', 'summary')] }
};

/** 分集的段落 [{id, label, labelEn, role}]：脚本段落自带的标签/角色优先，否则取模板，再否则用段落 id；只有镜头的分集是一段、没有名称 */
export function segmentsOf(script) {
  if (isFlat(script)) return (script.segments || []).map((s) => ({ id: s.id, label: '', labelEn: '', role: 'concept' }));
  const tpl = TEMPLATES[script?.template || DEFAULT_TEMPLATE];
  return (script?.segments || []).map((s) => {
    const t = tpl?.segments.find((x) => x.id === s.id) || SEGMENTS.find((x) => x.id === s.id);
    return { id: s.id, label: s.label || t?.label || s.id, labelEn: s.labelEn || t?.labelEn || s.label || s.id, role: ROLES.includes(s.role) ? s.role : t?.role || 'concept' };
  });
}

// ---------- 只有镜头（2026-12-21，TASK-20261221-002） ----------
// 一集就是一串镜头，不分“问题 / 概念 / 例子”这类段落。脚本格式里仍有 segments 一层（时间线、配音、渲染都按它读），
// 新分集固定只有一段：id 是 shot，没有名称，页面和视频里都不显示。上面的模板只给以前建的、画面代码按段落写的分集用。
export const FLAT_TEMPLATE = 'shots';
export const FLAT_SEGMENT = 'shot';
export const isFlat = (script) => script?.template === FLAT_TEMPLATE;
/** 新分集的 segments：一段，装全部台词 */
export const flatSegments = (lines) => [{ id: FLAT_SEGMENT, pre: 0.6, post: 0.6, lines }];
export const SHOT_COUNT_MAX = 200;
/** 占位旁白：新镜头还没写台词时先放的一句 */
export const placeholderText = (lang = 'zh') => lang === 'en' ? 'Placeholder for this shot.' : '这里写这个镜头的旁白。';
// 以前新建分集时自动放的几种占位句也算
const SAMPLE_LINES = ['这里写这个镜头的旁白。', '今天我们来想一个问题。', '先说清楚它是什么。', '举一个身边的例子。', '很多人以为……其实不是。', '最后，带走一句话。'];
export const isPlaceholder = (tts) => SAMPLE_LINES.includes(tts) || /^这里写“[^”]{1,24}”.{1,16}的旁白。$/.test(tts || '') || /^Placeholder for .{1,60}\.$/.test(tts || '');

/** 检查自带段落名称的老分集（自定义模板），返回错误列表 */
function validateSegments(segments) {
  const errors = [];
  if (!segments.length || segments.length > 8) return ['segments 要有 1–8 段'];
  const ids = new Set();
  for (const s of segments) {
    if (!SEGMENT_ID.test(s?.id || '')) errors.push('段落 id 只能是小写字母开头的字母、数字、-（≤24）：' + s?.id);
    else if (ids.has(s.id)) errors.push('段落 id 重复：' + s.id);
    ids.add(s?.id);
    if (typeof s?.label !== 'string' || !s.label.trim() || s.label.length > 12) errors.push('段落 ' + s?.id + ' 的名称 1–12 字');
    if (!ROLES.includes(s?.role)) errors.push('段落 ' + s?.id + ' 的画面角色必须是 ' + ROLES.join(' / '));
  }
  return errors;
}

export const FORMATS = {
  landscape: { id: 'landscape', label: '横屏 16:9', width: 1920, height: 1080 },
  portrait: { id: 'portrait', label: '竖屏 9:16', width: 1080, height: 1920 }
};

export const EPISODE_ID = /^[a-z][a-z0-9_-]{0,39}$/;
const LINE_ID = /^[a-z][a-z0-9_]{0,15}$/;

// 分集分组（2026-12-11，TASK-20261211-006）：用户自建，只用于分集列表的组织和定位，一个分集最多属于一个分组。
// 存在 data/video-studio/episode-groups.json（video-studio 写），接口见 backend/video-studio/CONTRACT.md“分集分组与检索”。
export const GROUP_ID = /^g-[0-9a-f]{8}$/;
export const GROUP_NAME_MAX = 30;
export const GROUP_LIMIT = 100;
export const GROUP_BATCH_MAX = 200;
// 分组文件格式版本：2 起数组顺序就是列表显示顺序（分组、组内分集、未分组分集），用户可拖动调整
export const GROUPS_FILE_VERSION = 2;
/** 分集标题最多几个字（脚本校验、改名接口、前端输入框共用） */
export const EPISODE_TITLE_MAX = 40;
/**
 * 删除分集（2026-12-11，TASK-20261211-008）：整集移到回收站，不是永久删除。
 * 回收站目录相对 data/video-studio/：<EPISODE_TRASH_DIR>/<时间>-<id>/，里面 data/ 是原分集目录，
 * scene/ 是 video-render 移来的场景代码（<id>/ 文件夹或 <id>.js）。video-studio 定目录，video-render 只认这个前缀。
 */
export const EPISODE_TRASH_DIR = 'trash/episodes';
/** 删除镜头（2026-12-21）：镜头说明、台词和渲染结果移到 data/video-studio/<SHOT_TRASH_DIR>/<时间>-<分集>/ */
export const SHOT_TRASH_DIR = 'trash/shots';
/**
 * 外部素材（2026-12-17，TASK-20261217-001）：用户导入的实拍视频、照片、录音或其他文件，作为本集素材。
 * 存在分集目录的 media/ 下（文件原样保存，任何类型都允许），备注写在 media/index.json；
 * 删除时移到 data/video-studio/<MEDIA_TRASH_DIR>/。怎么进画面由以后的设计决定，现在只负责导入、存放、预览和备注。
 */
export const MEDIA_DIR = 'media';
export const MEDIA_TRASH_DIR = 'trash/media';
export const MEDIA_MAX_BYTES = 8 * 1024 * 1024 * 1024;   // 一个文件最多 8 GB（4K 实拍视频）
export const MEDIA_NAME_MAX = 120;                        // 文件名最多 120 个字符（含扩展名）
export const MEDIA_LABEL_MAX = 60;
export const MEDIA_NOTE_MAX = 2000;
/** 按扩展名判断外部素材的种类：video / image / audio / other（other 也允许导入，只是页面上不能直接预览） */
export const MEDIA_KINDS = {
  video: ['mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi', 'mts', 'm2ts', '3gp'],
  image: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'tif', 'tiff', 'heic', 'heif', 'avif'],
  audio: ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'oga', 'opus', 'flac', 'aif', 'aiff', 'caf']
};
export function mediaKind(name) {
  const ext = String(name || '').toLowerCase().split('.').pop();
  for (const [k, list] of Object.entries(MEDIA_KINDS)) if (list.includes(ext)) return k;
  return 'other';
}
/** 校验分组名（先去掉首尾空白），返回错误列表 */
export function validateGroupName(name) {
  if (typeof name !== 'string' || !name.trim()) return ['分组名不能为空'];
  if ([...name.trim()].length > GROUP_NAME_MAX) return ['分组名最多 ' + GROUP_NAME_MAX + ' 个字'];
  if (/[\u0000-\u001f\u007f]/.test(name)) return ['分组名不能含控制字符'];
  return [];
}

/**
 * 分集数据目录布局（相对 data/video-studio/episodes/<id>/），各子目录只由一个服务写：
 *   script.json                 video-studio    旁白脚本
 *   audio/<line>.mp3, audio/manifest.json   video-voice   逐句配音与实测时长
 *   bgm/*.mp3, bgm.json         用户 / video-studio   配乐片段与拼接顺序（可选）
 *   timeline.json               video-studio    时间线与字幕切分
 *   render/<format>/            video-render    分段视频 seg_*.mp4 + segments.json
 *   stills/                     video-render    抽帧预览
 *   out/<format>/               video-compose   中间文件、成片 <id>_<format>.mp4、verify.json
 */
export const LAYOUT = { script: 'script.json', audio: 'audio', manifest: 'audio/manifest.json', bgm: 'bgm', bgmPlan: 'bgm.json', timeline: 'timeline.json', render: 'render', stills: 'stills', out: 'out' };

// 无旁白句（2026-12-11，TASK-20261211-009）：台词写了 hold（秒）就不配音，在时间线上按 hold 占时间；
// tts/sub/sub2 照常写画面上的文字，用作字幕轨和分镜说明。适合大字卡、鼓点剪辑这类没有旁白的片子。
/** 一集的时长目标和朗读字数上限（约 2 小时） */
export const MINUTES_MAX = 120;
export const SCRIPT_CHARS_MAX = 30000;
export const HOLD_MIN = 0.1;
export const HOLD_MAX = 60;
/** 这一句是不是无旁白句（不配音，时长取 hold） */
export const silentLine = (l) => l?.hold != null;

/** 校验旁白脚本，返回错误列表（空表示通过）。脚本格式见 backend/video-studio/CONTRACT.md */
export function validateScript(s) {
  const errors = [];
  if (!s || typeof s !== 'object') return ['脚本必须是 JSON 对象'];
  if (!Number.isInteger(s.episode) || s.episode < 0 || s.episode > 999) errors.push('episode 必须是 0–999 的整数（集数）');
  if (s.intro != null && !(typeof s.intro === 'number' && s.intro >= 0 && s.intro <= INTRO_MAX)) errors.push('intro（片头时长）必须是 0–' + INTRO_MAX + ' 秒，0 为没有片头');
  if (s.gap != null && !(typeof s.gap === 'number' && s.gap >= 0 && s.gap <= GAP_MAX)) errors.push('gap（句间停顿）必须是 0–' + GAP_MAX + ' 秒');
  if (s.series != null) {
    if (typeof s.series !== 'object' || Array.isArray(s.series)) errors.push('series 必须是对象，如 {"name": "系列名", "total": 8}');
    else {
      if (typeof s.series.name !== 'string' || [...s.series.name].length > SERIES_NAME_MAX || /[\u0000-\u001f\u007f]/.test(s.series.name)) errors.push('series.name（片头上的系列名称）最多 ' + SERIES_NAME_MAX + ' 个字，可以是空的');
      if (!Number.isInteger(s.series.total) || s.series.total < 0 || s.series.total > SERIES_TOTAL_MAX) errors.push('series.total（本季集数）必须是 0–' + SERIES_TOTAL_MAX + ' 的整数，0 为不画进度点');
    }
  }
  if (typeof s.title !== 'string' || !s.title.trim() || s.title.length > EPISODE_TITLE_MAX) errors.push('title 必须是 1–' + EPISODE_TITLE_MAX + ' 字的标题');
  if (!Array.isArray(s.segments)) { errors.push('segments 必须是数组'); return errors; }
  if (s.template != null && !TEMPLATE_ID.test(s.template)) errors.push('template 不对');
  if (s.lang != null && s.lang !== 'zh' && s.lang !== 'en') errors.push('lang 只能是 zh 或 en（视频里段落标签的语言）');
  const tpl = TEMPLATES[s.template || DEFAULT_TEMPLATE];
  if (isFlat(s)) {
    if (s.segments.length !== 1 || s.segments[0]?.id !== FLAT_SEGMENT) errors.push('这一集只有镜头、不分段：segments 必须正好一项，id 为 ' + FLAT_SEGMENT + '，全部台词按顺序放在它的 lines 里');
  } else if (tpl) {
    // 老分集：段落顺序固定，可以少几段（镜头删光的段落会去掉），不能乱序、重复或多出别的段
    const order = tpl.segments.map((x) => x.id);
    const at = s.segments.map((x) => order.indexOf(x?.id));
    if (!at.length || at.some((x, i) => x < 0 || (i > 0 && x <= at[i - 1]))) errors.push('segments 必须按顺序取自：' + order.join(' → ') + '（模板 ' + tpl.id + '），可以少几段，不能乱序、重复或为空');
  } else {
    // 用自定义模板建的老分集：段落自带名称和画面角色
    errors.push(...validateSegments(s.segments));
  }
  const ids = new Set();
  let chars = 0;
  for (const seg of s.segments) {
    if (!Array.isArray(seg?.lines) || !seg.lines.length) { errors.push('段落 ' + seg?.id + ' 至少需要一句旁白'); continue; }
    for (const l of seg.lines) {
      if (!LINE_ID.test(l?.id || '')) errors.push('旁白 id 只能用小写字母开头、字母数字下划线（≤16）：' + l?.id);
      else if (ids.has(l.id)) errors.push('旁白 id 重复：' + l.id);
      ids.add(l?.id);
      if (typeof l?.tts !== 'string' || !l.tts.trim() || l.tts.length > 300) errors.push('旁白 ' + l?.id + ' 的 tts（朗读文本）必须是 1–300 字');
      if (l?.sub != null && (typeof l.sub !== 'string' || l.sub.length > 300)) errors.push('旁白 ' + l?.id + ' 的 sub（字幕）不超过 300 字');
      if (l?.sub2 != null && (typeof l.sub2 !== 'string' || l.sub2.length > 300)) errors.push('旁白 ' + l?.id + ' 的 sub2（第二语言字幕）不超过 300 字');
      if (l?.speed != null && !(typeof l.speed === 'number' && l.speed >= 0.5 && l.speed <= 2)) errors.push('旁白 ' + l?.id + ' 的 speed（语速）必须是 0.5–2');
      if (l?.speaker != null && !isActorName(l.speaker)) errors.push('旁白 ' + l?.id + ' 的 speaker（说话角色）必须是素材名或角色名，1–' + ACTOR_MAX + ' 个字，不含引号和括号');
      if (l?.voice_id != null && (typeof l.voice_id !== 'string' || l.voice_id.length > 100)) errors.push('旁白 ' + l?.id + ' 的 voice_id 不超过 100 字');
      if (l?.hold != null && !(typeof l.hold === 'number' && l.hold >= HOLD_MIN && l.hold <= HOLD_MAX)) errors.push('旁白 ' + l?.id + ' 的 hold（无旁白句的时长）必须是 ' + HOLD_MIN + '–' + HOLD_MAX + ' 秒');
      if (!silentLine(l)) chars += (l?.tts || '').length;
    }
  }
  if (chars > SCRIPT_CHARS_MAX) errors.push('整集朗读文本超过 ' + SCRIPT_CHARS_MAX + ' 字');
  if (s.voice != null && typeof s.voice !== 'object') errors.push('voice 必须是对象');
  if (s.voices != null && (typeof s.voices !== 'object' || Array.isArray(s.voices))) errors.push('voices（各角色音色）必须是对象，如 {"角色名": {"voice_id": "…"}}');
  if (s.subtitles != null) errors.push(...validateSubtitles(s.subtitles));
  if (s.style != null && !/^[a-z][a-z0-9-]{1,39}$/.test(s.style)) errors.push('style 必须是风格库里的风格 id（如 classroom-warm）');
  return errors;
}

// ---------- 字幕设置（2026-12-10） ----------
// script.subtitles：是否烧录进画面、字号倍数、位置、描边、底条、双语（第二行用 line.sub2）。不写就是默认值。
export const SUBTITLE_DEFAULTS = { burn: true, size: 1, position: 'bottom', outline: 'normal', box: false, bilingual: false };
export const SUBTITLE_POSITIONS = ['bottom', 'raised', 'top'];
export const SUBTITLE_OUTLINES = ['none', 'thin', 'normal', 'thick'];
export function subtitleSettings(script) {
  const v = { ...SUBTITLE_DEFAULTS, ...(script?.subtitles || {}) };
  return { burn: v.burn !== false, size: Number(v.size) || 1, position: SUBTITLE_POSITIONS.includes(v.position) ? v.position : 'bottom', outline: SUBTITLE_OUTLINES.includes(v.outline) ? v.outline : 'normal', box: !!v.box, bilingual: !!v.bilingual };
}
/** 和默认值一样时返回 null（指纹里不出现，老结果不会因为加了这个功能而过期） */
export function subtitleKey(script) {
  const v = subtitleSettings(script);
  return JSON.stringify(v) === JSON.stringify(SUBTITLE_DEFAULTS) ? null : v;
}
export function validateSubtitles(v) {
  const errors = [];
  if (typeof v !== 'object' || Array.isArray(v)) return ['subtitles 必须是对象'];
  if (v.burn != null && typeof v.burn !== 'boolean') errors.push('subtitles.burn 必须是 true/false');
  if (v.size != null && !(typeof v.size === 'number' && v.size >= 0.6 && v.size <= 1.6)) errors.push('subtitles.size（字号倍数）必须是 0.6–1.6');
  if (v.position != null && !SUBTITLE_POSITIONS.includes(v.position)) errors.push('subtitles.position 只能是 ' + SUBTITLE_POSITIONS.join(' / '));
  if (v.outline != null && !SUBTITLE_OUTLINES.includes(v.outline)) errors.push('subtitles.outline 只能是 ' + SUBTITLE_OUTLINES.join(' / '));
  if (v.box != null && typeof v.box !== 'boolean') errors.push('subtitles.box 必须是 true/false');
  if (v.bilingual != null && typeof v.bilingual !== 'boolean') errors.push('subtitles.bilingual 必须是 true/false');
  return errors;
}

/** 时间线内容指纹（纯 JS，渲染页面也能用）：整集分段渲染据此判断旧分段能否沿用（字幕文字、字幕样式、段落标签等不改帧数的变化也算） */
export function timelineKey(tl) {
  const s = JSON.stringify(tl || null);
  let a = 0x811c9dc5, b = 0x01000193 ^ s.length;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193) >>> 0; b = Math.imul(b ^ c, 0x5bd1e995) >>> 0; }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
}
