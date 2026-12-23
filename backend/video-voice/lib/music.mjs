// MiniMax 音乐生成（纯音乐）适配器：给一集生成一首贯穿全集的背景音乐。
// 官方文档（2026-12-08 核对）：
//   国际站 https://platform.minimax.io/docs/api-reference/music-generation（POST https://api.minimax.io/v1/music_generation）
//   国内站 https://platform.minimax.cn/docs/api-reference/music-generation（文档示例地址 https://api.minimax.cn/v1/music_generation）
//   请求 {model, prompt, is_instrumental:true, output_format:'hex', audio_setting}；返回 data.audio（hex）、data.status（2=完成）、extra_info.music_duration（毫秒）、base_resp。
//   没有时长参数，曲长由模型决定。2026-08-20 起付费音乐接口不再面向新用户，free 模型已停止服务。
// 国内站沿用配音已实测可用的地址（REGIONS.cn）。只请求一次，不自动重试（会扣费）。
import { ServiceError } from '../../../contracts/video-service.mjs';
import { REGIONS } from './minimax.mjs';

export const MUSIC_MODELS = ['music-3.0', 'music-2.6'];

const ERRORS = {
  1002: ['MUSIC_RATE_LIMIT', '音乐生成请求过于频繁'],
  1004: ['MUSIC_AUTH_FAILED', 'API Key 无效或已过期'],
  2049: ['MUSIC_AUTH_FAILED', 'API Key 无效：国际站和国内站的 Key 不通用'],
  1008: ['MUSIC_BALANCE', '账户余额不足'],
  2153: ['MUSIC_NOT_AVAILABLE', '这个账户不能用音乐生成接口（2026-08-20 起只对历史付费用户开放）；可在 MiniMax Audio 网页生成后把文件放进 bgm/'],
  1026: ['MUSIC_INVALID_TEXT', '描述里有敏感内容'],
  2013: ['MUSIC_INVALID_PARAMS', '音乐生成参数无效']
};

export async function generateMusic({ apiKey, region = 'intl', model = 'music-3.0', prompt }) {
  const base = (REGIONS[region] || REGIONS.intl).base;
  const body = { model, prompt, is_instrumental: true, output_format: 'hex', audio_setting: { sample_rate: 44100, bitrate: 256000, format: 'mp3' } };
  let res;
  try {
    res = await fetch(base + '/v1/music_generation', { method: 'POST', headers: { authorization: 'Bearer ' + apiKey, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(600000) });
  } catch (error) {
    throw new ServiceError('MUSIC_UNREACHABLE', '无法连接音乐生成服务（' + base + '）：' + error.message, 502);
  }
  const data = await res.json().catch(() => null);
  const code = data?.base_resp?.status_code;
  if (!res.ok || code !== 0 || !data?.data?.audio) {
    const [c, msg] = ERRORS[code] || ['MUSIC_FAILED', '音乐生成失败（HTTP ' + res.status + (code != null ? '，错误码 ' + code : '') + '）'];
    throw new ServiceError(c, msg + (data?.base_resp?.status_msg ? '：' + data.base_resp.status_msg : ''), 502, { providerCode: code ?? null });
  }
  return { audio: Buffer.from(data.data.audio, 'hex'), durationMs: data.extra_info?.music_duration ?? null, traceId: data.trace_id || null };
}
