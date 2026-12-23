// 剪辑页使用的分镜数据源。演示实现保留在 storyboard-demo.ts，便于离线查看界面。
import type { StoryboardSource } from './storyboard';
import { httpSource } from './storyboard-http';

export const storyboardSource: StoryboardSource = httpSource;
