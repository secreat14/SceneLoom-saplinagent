// 素材库（2026-12-17，TASK-20261217-001）：二级分页 模型素材 / 音乐素材 / 音色素材（声音克隆）/ 风格素材。
// 风格以后会扩展成整体的 AI 生成画风（包括画面元素和界面样式），现在仍是颜色、灯光、字体和字幕。
import { useState } from 'react';
import { AssetsView } from './AssetsView';
import { MusicLibraryView } from './MusicLibraryView';
import { VoiceCloneView } from './VoiceCloneView';
import { StylesView } from './StylesView';
import { usePT } from './shared';

export type LibTab = 'models' | 'music' | 'voice' | 'styles';
const LIB_TABS: LibTab[] = ['models', 'music', 'voice', 'styles'];
const KEY = 'tv-lib-tab';

export function LibraryView({ initial }: { initial?: LibTab | null }) {
  const P = usePT();
  const L = P.lib;
  const [tab, setTabRaw] = useState<LibTab>(() => {
    if (initial && LIB_TABS.includes(initial)) return initial;
    const v = localStorage.getItem(KEY) as LibTab;
    return LIB_TABS.includes(v) ? v : 'models';
  });
  const setTab = (k: LibTab) => { localStorage.setItem(KEY, k); setTabRaw(k); };
  return <div className="tv-lib">
    <nav className="tv-lib-tabs" role="tablist" aria-label={P.tabs.assets}>
      {LIB_TABS.map((k) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'is-on' : ''} onClick={() => setTab(k)}>{L.tabs[k]}</button>)}
    </nav>
    {tab === 'voice' || tab === 'styles' ? <p className="tv-muted tv-lib-hint">{L.hints[tab]}</p> : null}
    {tab === 'models' ? <AssetsView /> : tab === 'music' ? <MusicLibraryView /> : tab === 'voice' ? <VoiceCloneView /> : <StylesView />}
  </div>;
}
