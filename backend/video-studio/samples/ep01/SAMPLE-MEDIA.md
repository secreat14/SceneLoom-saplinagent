# 样例分集 ep01 的媒体文件（2026-12-10 决定）

- `script.json` 与场景代码（`backend/video-render/scene/episodes/ep01/`）是本项目自己写的，随源码发布。
- `audio/`（旁白）和 `bgm/`（配乐）是用 MiniMax 生成的。2026-12-10 核对时，MiniMax 官方服务条款页面的正文无法读取，生成内容能否随软件再分发没有得到确认。
- 因此：上架或对外分发的包里**不放** `audio/`、`bgm/`、`bgm.json`、`bgm.chain.json`，只放 `script.json` 和本说明。收到包的用户用自己的 MiniMax Key 配音，或在剪辑页“配音”页签上传自己的录音。
- 本机已有的这些文件没有删除：已移到 `data/video-studio/sample-media/ep01/`（被 Git 忽略，不进分发包），本机的 ep01 数据目录里另有一份正在使用的副本。
- 以后确认了 MiniMax 条款允许再分发，可以把它们移回本目录，并在 `THIRD_PARTY_NOTICES.md` 写明来源。
- 官方条款入口（需要在浏览器里打开）：https://platform.minimax.io/docs/guides/terms-of-service 、https://platform.minimax.cn/protocol/user-agreement
