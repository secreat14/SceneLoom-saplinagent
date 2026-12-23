// 分集分组（2026-12-11，TASK-20261211-006）：用户自建的分组，只用于分集列表的组织和定位。
// 一个分集最多属于一个分组；不在任何分组里的分集算“未分组”。只写 data/video-studio/episode-groups.json，
// 不碰 episodes/<id>/ 下的任何文件。接口见 CONTRACT.md“分集分组与检索”。
// 同日追加拖动排序：文件 version 2 起，数组顺序就是列表显示顺序（分组、组内分集、未分组分集）；只影响列表，不改脚本集数。
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ServiceError } from '../../../contracts/video-service.mjs';
import { EPISODE_ID, LAYOUT, GROUP_ID, GROUP_LIMIT, GROUP_BATCH_MAX, GROUPS_FILE_VERSION, validateGroupName } from '../../../contracts/video-episode.mjs';
import { DATA_ROOT, EPISODES_ROOT, readJson, writeJson } from './episodes.mjs';

const FILE = path.join(DATA_ROOT, 'episode-groups.json');

/** 现存分集（与 listEpisodes 同一判断：目录名合规且有 script.json），按 id 排序 */
function existingIds() {
  if (!fs.existsSync(EPISODES_ROOT)) return [];
  return fs.readdirSync(EPISODES_ROOT).filter((id) => EPISODE_ID.test(id) && fs.existsSync(path.join(EPISODES_ROOT, id, LAYOUT.script))).sort();
}

/**
 * 读文件并整理成合法结构 {groups, ungrouped}：丢掉格式不对的分组，同一分集出现多次时只留第一次（分组优先）。
 * version 1 的旧文件当时按 id 显示，这里把各组分集按 id 排好，保持用户看到的顺序不变。
 */
function load() {
  const raw = readJson(FILE, null);
  const old = !raw || !(Number(raw.version) >= 2);
  const seen = new Set();
  const once = (list) => (Array.isArray(list) ? list : []).filter((e) => typeof e === 'string' && EPISODE_ID.test(e) && !seen.has(e) && seen.add(e));
  const groups = [];
  for (const g of Array.isArray(raw?.groups) ? raw.groups : []) {
    if (!GROUP_ID.test(g?.id || '') || validateGroupName(g?.name).length || groups.some((x) => x.id === g.id)) continue;
    const episodes = once(g.episodes);
    groups.push({ id: g.id, name: g.name.trim(), episodes: old ? episodes.sort() : episodes, createdAt: g.createdAt || null, updatedAt: g.updatedAt || null });
  }
  return { groups, ungrouped: once(raw?.ungrouped) };
}

/** 原文件读不出来（被手工改坏）时先改名留底，再写新的，不悄悄覆盖 */
function save(state) {
  if (fs.existsSync(FILE) && readJson(FILE, null) === null) fs.renameSync(FILE, FILE + '.broken-' + Date.now());
  writeJson(FILE, { version: GROUPS_FILE_VERSION, groups: state.groups, ungrouped: state.ungrouped });
}

/** 未分组的完整顺序：记下来的顺序在前，没排过的现存分集按 id 跟在后面 */
function fullUngrouped(state, ids = existingIds()) {
  const grouped = new Set(state.groups.flatMap((g) => g.episodes));
  const listed = new Set(state.ungrouped);
  return [...state.ungrouped.filter((e) => !grouped.has(e)), ...ids.filter((e) => !grouped.has(e) && !listed.has(e))];
}

/** 对外输出：按用户顺序，只列现存分集 */
function view(state) {
  const ids = existingIds();
  const exists = new Set(ids);
  return {
    groups: state.groups.map((g) => ({ ...g, episodes: g.episodes.filter((e) => exists.has(e)) })),
    ungrouped: fullUngrouped(state, ids).filter((e) => exists.has(e))
  };
}

export const listGroups = () => view(load());

function needGroupId(id) {
  if (!GROUP_ID.test(id || '')) throw new ServiceError('INVALID_GROUP', '分组 id 格式不对：' + String(id).slice(0, 40), 400);
  return id;
}
function needGroup(state, id) {
  const g = state.groups.find((x) => x.id === needGroupId(id));
  if (!g) throw new ServiceError('GROUP_NOT_FOUND', '没有这个分组：' + id, 404);
  return g;
}
function needName(state, name, selfId = null) {
  const errors = validateGroupName(name);
  if (errors.length) throw new ServiceError('INVALID_GROUP', errors[0], 400, { errors });
  const n = name.trim();
  if (state.groups.some((g) => g.id !== selfId && g.name.toLowerCase() === n.toLowerCase())) throw new ServiceError('GROUP_NAME_TAKEN', '已经有叫“' + n + '”的分组了', 409);
  return n;
}
/** 要移动的分集：格式对、去重、必须存在 */
function needEpisodes(list, { allowEmpty = false } = {}) {
  if (!Array.isArray(list) || (!allowEmpty && !list.length) || list.length > GROUP_BATCH_MAX) throw new ServiceError('INVALID_GROUP', 'episodes 必须是 ' + (allowEmpty ? 0 : 1) + '–' + GROUP_BATCH_MAX + ' 个分集 id', 400);
  const bad = list.find((e) => typeof e !== 'string' || !EPISODE_ID.test(e));
  if (bad !== undefined) throw new ServiceError('INVALID_EPISODE_ID', '分集 id 格式不对：' + String(bad).slice(0, 40), 400);
  const exists = new Set(existingIds());
  const missing = list.filter((e) => !exists.has(e));
  if (missing.length) throw new ServiceError('EPISODE_NOT_FOUND', '分集不存在：' + missing.join('、'), 404, { missing });
  return [...new Set(list)];
}

/**
 * 把分集按给出的顺序放进 target（null 为未分组），插在 before 前面；before 为空时放到末尾。
 * 先把未分组的完整顺序记下来，这样“放到末尾”对未分组也成立，以后新建的分集排在它们后面。
 */
function place(state, episodes, target, before, now) {
  const move = new Set(episodes);
  if (before != null && (typeof before !== 'string' || move.has(before))) throw new ServiceError('INVALID_POSITION', '拖放位置不对：' + String(before).slice(0, 40), 400);
  state.ungrouped = fullUngrouped(state).filter((e) => !move.has(e));
  for (const g of state.groups) {
    const kept = g.episodes.filter((e) => !move.has(e));
    if (kept.length !== g.episodes.length) { g.episodes = kept; g.updatedAt = now; }
  }
  const list = target ? target.episodes : state.ungrouped;
  const at = before == null ? list.length : list.indexOf(before);
  if (at < 0) throw new ServiceError('INVALID_POSITION', '“' + before + '”不在' + (target ? '分组“' + target.name + '”' : '未分组') + '里', 400);
  list.splice(at, 0, ...episodes);
  if (target) target.updatedAt = now;
}

export function createGroup(b) {
  const state = load();
  if (state.groups.length >= GROUP_LIMIT) throw new ServiceError('GROUP_LIMIT', '分组最多 ' + GROUP_LIMIT + ' 个，先删掉不用的', 409);
  const name = needName(state, b?.name);
  const episodes = b?.episodes == null ? [] : needEpisodes(b.episodes, { allowEmpty: true });
  const now = new Date().toISOString();
  let id;
  do id = 'g-' + crypto.randomBytes(4).toString('hex'); while (state.groups.some((g) => g.id === id));
  const group = { id, name, episodes: [], createdAt: now, updatedAt: now };
  state.groups.push(group);
  if (episodes.length) place(state, episodes, group, null, now);
  save(state);
  const v = view(state);
  return { group: v.groups.find((g) => g.id === id), ...v };
}

export function renameGroup(id, b) {
  const state = load();
  const g = needGroup(state, id);
  const name = needName(state, b?.name, g.id);
  if (name !== g.name) { g.name = name; g.updatedAt = new Date().toISOString(); save(state); }
  const v = view(state);
  return { group: v.groups.find((x) => x.id === g.id), ...v };
}

/** 只删分组：里面的分集按组内顺序接到未分组末尾 */
export function deleteGroup(id) {
  const state = load();
  const g = needGroup(state, id);
  state.ungrouped = fullUngrouped(state);
  state.groups = state.groups.filter((x) => x.id !== g.id);
  state.ungrouped.push(...g.episodes);
  save(state);
  return { deleted: g.id, ...view(state) };
}

/** 移进分组（排在组尾）；group 为 null 时移出到未分组（排在末尾） */
export function assignEpisodes(b) {
  return moveEpisodes({ episodes: b?.episodes, group: b?.group ?? null, before: null });
}

/** 拖动排序：放进 group（null 为未分组）的 before 前面，before 为空放到末尾 */
export function moveEpisodes(b) {
  const state = load();
  const episodes = needEpisodes(b?.episodes);
  const target = b?.group == null ? null : needGroup(state, b.group);
  const before = b?.before == null || b.before === '' ? null : b.before;
  place(state, episodes, target, before, new Date().toISOString());
  save(state);
  return view(state);
}

/** 分组的新顺序：必须正好是现有全部分组 id 的一个排列 */
export function orderGroups(b) {
  const state = load();
  const ids = b?.groups;
  if (!Array.isArray(ids)) throw new ServiceError('INVALID_GROUP', 'groups 必须是分组 id 列表', 400);
  ids.forEach(needGroupId);
  const have = new Set(state.groups.map((g) => g.id));
  if (ids.length !== have.size || new Set(ids).size !== ids.length || ids.some((x) => !have.has(x))) {
    throw new ServiceError('GROUP_ORDER_MISMATCH', '分组列表和现有分组对不上，请刷新后再试', 409, { groups: [...have] });
  }
  const byId = new Map(state.groups.map((g) => [g.id, g]));
  state.groups = ids.map((x) => byId.get(x));
  save(state);
  return view(state);
}

/**
 * 分集删除后（2026-12-11，TASK-20261211-008）：从分组和未分组顺序里去掉这个 id，
 * 免得以后新建同名分集时接上旧位置。没记过这个分集就不写文件。
 */
export function forgetEpisode(id) {
  const state = load();
  let changed = false;
  for (const g of state.groups) {
    if (!g.episodes.includes(id)) continue;
    g.episodes = g.episodes.filter((e) => e !== id);
    g.updatedAt = new Date().toISOString();
    changed = true;
  }
  if (state.ungrouped.includes(id)) { state.ungrouped = state.ungrouped.filter((e) => e !== id); changed = true; }
  if (changed) save(state);
  return view(state);
}
