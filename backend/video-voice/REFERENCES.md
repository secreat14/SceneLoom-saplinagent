# video-voice 外部来源

| 平台 | 官方网址 | 机构域名 | 用途 | 登录/权限 | 适用版本 | 最后核对 | 任务 |
|---|---|---|---|---|---|---|---|
| MiniMax 语音合成 T2A HTTP（国际站） | https://platform.minimax.io/docs/api-reference/speech-t2a-http | minimax.io | 旁白合成；接口 `POST https://api.minimax.io/v1/t2a_v2`、请求/响应字段、错误码 | 用户自己的 API Key（Bearer） | T2A v2 | 2026-12-07 | TASK-20261207-002 |
| MiniMax 国内站 | https://api.minimaxi.com（**未核实**） | minimaxi.com | 国内账户可选区域 | 用户自己的 API Key（与国际站 Key 不通用） | – | 官方文档未核实；2026-12-08 用用户 Key 实测鉴权通过（返回 1008 余额不足） | TASK-20261207-002 / 003 |
| MiniMax 音乐生成（国际站） | https://platform.minimax.io/docs/api-reference/music-generation | minimax.io | 生成整集背景音乐；`POST https://api.minimax.io/v1/music_generation`、`is_instrumental`、2026-08-20 起不再面向新用户 | 用户自己的 API Key；只对历史付费用户开放 | music-3.0 / music-2.6 | 2026-12-08 | TASK-20261208-001 |
| MiniMax 音乐生成（国内站） | https://platform.minimax.cn/docs/api-reference/music-generation | minimax.cn | 同上；文档示例地址 `https://api.minimax.cn/v1/music_generation`（与配音所用 api.minimaxi.com 是否等价未核实） | 同上；2026-12-08 实测返回 2153（账户不可用） | music-3.0 / music-2.6 | 2026-12-08 | TASK-20261208-001 |

说明：错误码 1008（余额不足）不在上述官方页面的错误码表中，是按常见返回映射的，已在 TODO.md 记为待核实。模型与音色 ID 以官方文档为准，界面清单可能落后。
