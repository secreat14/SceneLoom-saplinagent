// 无头浏览器：优先用 Playwright 自带的 Chromium；本机没有时改用已安装的 Google Chrome。
// 默认走 SwiftShader 软件渲染（跨机器结果稳定、可逐像素复现）；设 VIDEO_RENDER_GPU=1 走硬件 GL，快但不保证跨机器像素一致。
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const SOFTWARE = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--disable-gpu-vsync', '--disable-frame-rate-limit'];
const HARDWARE = ['--ignore-gpu-blocklist', '--enable-webgl', '--disable-gpu-vsync', '--disable-frame-rate-limit'];

export function browserMode() {
  let bundled = null;
  try { bundled = chromium.executablePath(); } catch { bundled = null; }
  const hasBundled = !!bundled && fs.existsSync(bundled);
  return { channel: hasBundled ? 'bundled' : 'chrome', gpu: process.env.VIDEO_RENDER_GPU === '1' };
}

export async function launch() {
  const mode = browserMode();
  const args = mode.gpu ? HARDWARE : SOFTWARE;
  try {
    return await chromium.launch({ headless: true, args, ...(mode.channel === 'chrome' ? { channel: 'chrome' } : {}) });
  } catch (error) {
    const e = new Error('无法启动渲染浏览器：请安装 Google Chrome，或在 backend/video-render 下运行 npx playwright install chromium。原始错误：' + String(error.message).split('\n')[0]);
    e.code = 'BROWSER_UNAVAILABLE';
    throw e;
  }
}

/** 打开一张空白页并注入打包好的场景脚本 */
export async function openPage(src, w, h, onLog = () => {}) {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall due to ReadPixels/.test(m.text())) onLog('[page ' + m.type() + '] ' + m.text()); });
    page.on('pageerror', (e) => onLog('[pageerror] ' + e.message));
    await page.setContent('<!doctype html><html><body style="margin:0;background:#000;overflow:hidden"></body></html>');
    await page.addScriptTag({ content: src });
    // 等系统中文字体就绪，避免首帧字幕用回退字体
    await page.evaluate(async () => { await document.fonts.ready; });
    return { browser, page };
  } catch (error) {
    await browser.close().catch(() => {});
    throw error;
  }
}

export const dataUrlBytes = (d) => Buffer.from(d.slice(d.indexOf(',') + 1), 'base64');
