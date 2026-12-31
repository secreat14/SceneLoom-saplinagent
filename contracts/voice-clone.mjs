// 声音克隆的共享约定（TASK-20261216-001）：video-voice 与 voice-clone 两个服务共用，只放与实现无关的常量和校验。
// 脚本（全集、角色或一句）的音色写成 clone:<音色编号> 时，配音由本机 voice-clone 服务合成，不走 MiniMax、不扣费。
export const CLONE_PREFIX = 'clone:';
/** 音色编号：小写字母或数字开头，2–32 位，可含 - 和 _ */
export const PROFILE_ID = /^[a-z0-9][a-z0-9_-]{1,31}$/;
export const PROFILE_NAME_MAX = 40;
/** 一次合成的文字上限（一句旁白远小于这个数） */
export const SPEAK_TEXT_MAX = 2000;
/** 语速：合成后用 ffmpeg atempo 变速（不变调） */
export const SPEED_MIN = 0.5;
export const SPEED_MAX = 2;
/** 音色录音的时长（秒）：太短学不到音色，太长拖慢每一次合成 */
export const REFERENCE_MIN_SEC = 3;
export const REFERENCE_MAX_SEC = 60;

export const isCloneVoice = (voiceId) => typeof voiceId === 'string' && voiceId.startsWith(CLONE_PREFIX);
export const cloneProfileId = (voiceId) => (isCloneVoice(voiceId) ? voiceId.slice(CLONE_PREFIX.length) : null);
export const cloneVoiceId = (profileId) => CLONE_PREFIX + profileId;
