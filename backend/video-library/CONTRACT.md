# video-library HTTP 契约 v1

2026-12-07，TASK-20261207-003。本机回环，只由 video-studio 调用。浏览器和 MCP 都经 video-studio 的 `/library/*` 原样转发。

错误格式：`{error:{service:'video-library', code, message, detail?}}`。

## 接口

| 方法 地址 | 输入 | 成功输出 |
|---|---|---|
| GET /health | – | `{ready:true, service}` |
| GET /styles | – | `{styles:[{id,name,description,base,builtin,updatedAt,swatch:[#hex×6]}], defaultId, paletteKeys}` |
| GET /styles/:id | – | `{style: 定义(只含覆盖项), resolved:{palette,light,font,subtitle}}` |
| GET /styles/:id/resolved | – | `{id, name, style: resolved}`（video-studio 渲染前调用） |
| PUT /styles/:id | `{name, description?, base?, palette?, light?, font?, subtitle?}` | `{style, resolved}`；不存在就新建 |
| POST /styles/:id/duplicate | `{id:新id, name?}` | 201 `{style, resolved}`（展开为完整取值，base=classroom-warm） |
| DELETE /styles/:id | – | `{deleted, trashed}` |
| GET /assets?style= | – | `{assets:[{name,label,className,file,bytes}], files, groups, thumbs:{style,updatedAt,stale,items}, packHash, latestSnapshot, savedCurrent}` |
| POST /jobs/thumbnails | `{style?, names?}` | 202 Job；result `{style, count}` |
| GET /assets/:name/snapshots | – | 素材快照（2026-12-11）：`{asset, keep:10, current:{file,sha256,bytes,shared}, snapshots:[{id,asset,label,file,sha256,bytes,lock,shared,kind:'auto'\|'before-ai'\|'backup'\|'manual',note,createdAt,thumb,same}]}`，新的在前 |
| POST /assets/:name/snapshots | `{note?, kind?:'before-ai'\|'manual'}` | 201 `{skipped, snapshot}`；和这个素材最近一份相同则 `skipped:true`（kind 为 before-ai 时把那一份改标为 before-ai 并记下 note）；超过 10 份删掉最旧的 |
| GET /assets/:name/snapshots/:id | – | `{snapshot, content, same, current}` |
| POST /assets/:name/snapshots/:id/restore | – | `{asset, restoredFrom, backup, backupSkipped, sha256}`；先存 backup，再经 video-render `PUT /assets/:name/source` 写回 |
| DELETE /assets/:name/snapshots/:id | – | `{deleted, asset, trashed}` |
| GET /snapshots | – | 整包快照（旧，2026-12-11 起页面和 MCP 不再使用，保留接口与已有数据）：`{snapshots:[{id,kind:'manual'\|'auto'\|'backup',note,createdAt,packHash,files,bytes,thumbs?}]}` |
| POST /snapshots | `{note?}` | 201 `{skipped:false, snapshot}` |
| GET /snapshots/:id | – | `{snapshot, files:[{path,sha256}], diffFromCurrent:[{path,change}], identical}` |
| GET /snapshots/:id/source/<group/file> | – | `{path, content}` |
| POST /snapshots/:id/restore | `{groups?: ['assets'\|'series'\|'style'\|'episodes'\|'lock']}` | `{restoredFrom, backup, restored, ...}`，恢复前自动建 backup 快照 |
| DELETE /snapshots/:id | – | `{deleted, trashed}` |
| GET /files/<rel> | – | 文件流（只开放 png/json，不含 trash） |
| GET /jobs/:id · POST /jobs/:id/cancel | – | Job |

## 风格字段

字段由 `contracts/video-style.mjs` 校验，未知字段会被拒绝。

- `palette`：19 个键，每个值都是 `#RRGGBB`。
- `light`：`hemi{sky,ground,intensity}`、`key{color,intensity}`、`fill{color,intensity}`，强度在 0–5 之间。
- `font`：`{family}`。
- `subtitle`：`{size 24–120, primary, outline, outlineWidth 0–12}`。

## 错误码

| code | 调用方处理 |
|---|---|
| INVALID_STYLE（detail.errors） | 逐条显示并修正 |
| INVALID_STYLE_ID / INVALID_SNAPSHOT_ID / INVALID_PATH / INVALID_ASSET / INVALID_KIND | 调用错误 |
| STYLE_NOT_FOUND / SNAPSHOT_NOT_FOUND / FILE_NOT_FOUND / ASSET_NOT_FOUND | 刷新列表 |
| SOURCE_UNAVAILABLE（502） | video-render 读不到素材源码，稍后重试 |
| ASSET_FILE_MOVED（409，来自 video-render） | 素材已换到别的源文件，这份快照不能直接恢复 |
| STYLE_READONLY（403） | 内置风格只能复制后再改 |
| STYLE_EXISTS（409） | 换一个新 id |
| STYLE_IN_USE（409） | 先删除或改动继承它的风格 |
| STYLE_CYCLE | base 链有循环或过深 |
| SNAPSHOT_CORRUPT | 快照文件损坏，删掉即可 |
| RENDER_BUSY（409，来自 video-render） | 等渲染或校验结束后再恢复 |
| RESTORE_BROKEN（来自 video-render） | 恢复后场景打包失败，已自动回滚到恢复前的状态 |
| DEPENDENCY_UNAVAILABLE | 重启应用 |

## 兼容性

v1 新增，没有旧调用方。2026-12-11（TASK-20261208-001）新增素材快照接口；整包快照不再自动保存，旧接口和已有数据保留。分集 `script.style` 缺省时视为 `classroom-warm`。
