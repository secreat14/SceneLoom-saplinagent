// 资产注册表：全季可用的模型只有这些。分集只能通过这里创建资产。
import { Robot } from './robot.js';
import { Kid } from './kid.js';
// 一个资产一个文件（2026-12-11）：素材快照按资产保存与恢复，互不影响
import { Monitor } from './monitor.js';
import { Keyboard } from './keyboard.js';
import { Microphone } from './microphone.js';
import { Webcam } from './webcam.js';
import { Chip } from './chip.js';
import { Speaker } from './speaker.js';
import { Printer } from './printer.js';
import { Hand } from './hand.js';
import { Switch } from './switch.js';
import { Cup } from './cup.js';
import { Chopstick } from './chopstick.js';
// 旧作《计算机素养课》第 2–8 集的道具（2026-12-11 从“成片内容”导入，造型未改，一个素材一个文件）
import { PixelWall } from './pixelwall.js';
import { BitRow } from './bitrow.js';
import { BitPair } from './bitpair.js';
import { Clock } from './clock.js';
import { Counter } from './counter.js';
import { Desk } from './desk.js';
import { Warehouse } from './warehouse.js';
import { Bag } from './bag.js';
import { Book } from './book.js';
import { StepCard } from './stepcard.js';
import { TeaCup } from './teacup.js';
import { Kettle } from './kettle.js';
import { Bug } from './bug.js';
import { Router } from './router.js';
import { Server } from './server.js';
import { Parcel } from './parcel.js';
import { Cloud } from './cloud.js';
import { PhotoCard } from './photocard.js';
import { Divider } from './divider.js';
import { Shield } from './shield.js';
import { Padlock } from './padlock.js';
import { Phone } from './phone.js';
// 宣传片与设备类素材（2026-12-11 TASK-20261211-011 新建）
import { Laptop } from './laptop.js';

// 道具构件也从这里导出：分集文件只允许 import 这一个入口
export { createTube, createFlow, createDot, createPill, createBubble, createStamp, createStepChip } from './props.js';

export const ASSETS = {
  robot: { label: '机器人', create: () => new Robot() },
  kid: { label: '孩子', create: () => new Kid() },
  monitor: { label: '屏幕', create: () => new Monitor() },
  keyboard: { label: '键盘', create: () => new Keyboard() },
  microphone: { label: '话筒', create: () => new Microphone() },
  webcam: { label: '摄像头', create: () => new Webcam() },
  chip: { label: '芯片', create: () => new Chip() },
  speaker: { label: '音箱', create: () => new Speaker() },
  printer: { label: '打印机', create: () => new Printer() },
  hand: { label: '小手', create: () => new Hand() },
  switch: { label: '开关', create: () => new Switch() },
  cup: { label: '水杯', create: () => new Cup() },
  chopstick: { label: '筷子', create: () => new Chopstick() },
  // 表示与计算（旧作第 2、3 集）
  pixelwall: { label: '像素墙', create: () => new PixelWall() },
  bitrow: { label: '八位开关', create: () => new BitRow() },
  bitpair: { label: '两位开关', create: () => new BitPair() },
  clock: { label: '时钟', create: () => new Clock() },
  counter: { label: '计数器', create: () => new Counter() },
  // 存储（旧作第 4 集）
  desk: { label: '工作台', create: () => new Desk() },
  warehouse: { label: '仓库', create: () => new Warehouse() },
  bag: { label: '书包', create: () => new Bag() },
  book: { label: '作文本', create: () => new Book() },
  // 程序与步骤（旧作第 5 集；旧名 cup 已被透明水杯占用，茶杯改名 teacup）
  stepcard: { label: '步骤卡', create: () => new StepCard() },
  teacup: { label: '茶杯', create: () => new TeaCup() },
  kettle: { label: '水壶', create: () => new Kettle() },
  bug: { label: '小虫子', create: () => new Bug() },
  // 网络（旧作第 6 集）
  router: { label: '路由器', create: () => new Router() },
  server: { label: '服务器', create: () => new Server() },
  parcel: { label: '包裹', create: () => new Parcel() },
  cloud: { label: '云', create: () => new Cloud() },
  // 机器学习（旧作第 7 集）
  photocard: { label: '照片卡', create: () => new PhotoCard() },
  divider: { label: '分界线', create: () => new Divider() },
  // 上网安全（旧作第 8 集；旧名 lock 与指纹基线同名，改名 padlock）
  shield: { label: '盾牌', create: () => new Shield() },
  padlock: { label: '锁', create: () => new Padlock() },
  phone: { label: '手机', create: () => new Phone() },
  // 设备（2026-12-11 新建）
  laptop: { label: '笔记本电脑', create: () => new Laptop() }
};

/** 分集只能通过这里创建资产；未注册的名字直接报错 */
export function makeAssets(names) {
  const out = {};
  for (const n of names) {
    if (!ASSETS[n]) throw new Error('未注册的资产：' + n);
    out[n] = ASSETS[n].create();
  }
  return out;
}
