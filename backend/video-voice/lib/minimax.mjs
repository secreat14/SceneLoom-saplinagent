// MiniMax 同步语音合成（T2A v2，HTTP 非流式）适配器。
// 官方文档（2026-12-07 核对）：https://platform.minimax.io/docs/api-reference/speech-t2a-http
//   POST {base}/v1/t2a_v2，Authorization: Bearer <API key>，返回 data.audio（hex）与 base_resp。
// 国内站地址 api.minimaxi.com 未能打开官方页面核对，标记为未核实（见 REFERENCES.md）。
import { ServiceError } from '../../../contracts/video-service.mjs';

export const REGIONS = {
  intl: { label: 'MiniMax 国际站', base: 'https://api.minimax.io', verified: true },
  cn: { label: 'MiniMax 国内站（地址未核实）', base: 'https://api.minimaxi.com', verified: false }
};
export const MODELS = ['speech-2.8-hd', 'speech-2.8-turbo', 'speech-2.6-hd', 'speech-2.6-turbo', 'speech-02-hd', 'speech-02-turbo'];
export const EMOTIONS = ['happy', 'sad', 'angry', 'fearful', 'disgusted', 'surprised', 'calm', 'fluent', 'whisper'];

// 官方错误码 → 稳定错误码与可执行的提示
const ERRORS = {
  1000: ['TTS_UNKNOWN', '配音服务未知错误，请稍后重试', true],
  1001: ['TTS_TIMEOUT', '配音服务超时，请稍后重试', true],
  1002: ['TTS_RATE_LIMIT', '配音请求过于频繁', true],
  1004: ['TTS_AUTH_FAILED', '配音 API Key 无效或已过期，请在“配音设置”里重新填写', false],
  2049: ['TTS_AUTH_FAILED', '配音 API Key 无效：国际站和国内站的 Key 不通用，请在“配音设置”里确认区域，或重新填写', false],
  1008: ['TTS_BALANCE', '配音账户余额不足：请到 MiniMax 开放平台充值后再试（已配好的句子不会重复扣费）', false],
  1039: ['TTS_RATE_LIMIT', '配音请求超过每分钟额度', true],
  1042: ['TTS_INVALID_TEXT', '朗读文本里不可见字符过多', false],
  2013: ['TTS_INVALID_PARAMS', '配音参数无效（检查音色 ID、语速、情绪）', false]
};

export async function synthesize({ apiKey, region = 'intl', model = 'speech-2.6-hd', text, voice }) {
  const base = (REGIONS[region] || REGIONS.intl).base;
  const voice_setting = { voice_id: voice.voice_id, speed: voice.speed ?? 1 };
  if (voice.vol != null) voice_setting.vol = voice.vol;
  if (voice.pitch != null) voice_setting.pitch = voice.pitch;
  if (voice.emotion) voice_setting.emotion = voice.emotion;
  const body = { model, text, stream: false, output_format: 'hex', voice_setting, audio_setting: { sample_rate: 32000, bitrate: 128000, format: 'mp3', channel: 1 } };
  let res;
  try {
    res = await fetch(base + '/v1/t2a_v2', { method: 'POST', headers: { authorization: 'Bearer ' + apiKey, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) });
  } catch (error) {
    throw Object.assign(new ServiceError('TTS_UNREACHABLE', '无法连接配音服务（' + base + '）：' + error.message, 502), { retry: true });
  }
  const data = await res.json().catch(() => null);
  const code = data?.base_resp?.status_code;
  if (!res.ok || code !== 0 || !data?.data?.audio) {
    const [c, msg, retry] = ERRORS[code] || ['TTS_FAILED', '配音失败（HTTP ' + res.status + (code != null ? '，错误码 ' + code : '') + '）', res.status >= 500];
    throw Object.assign(new ServiceError(c, msg + (data?.base_resp?.status_msg ? '：' + data.base_resp.status_msg : ''), 502), { retry });
  }
  return { audio: Buffer.from(data.data.audio, 'hex'), lengthMs: data.extra_info?.audio_length ?? null };
}
