// 资产：两位开关（只有两位的 BitRow，演示 2 位能组合出 4 种状态）。一个资产一个文件，素材快照按资产保存。
// 来源：旧作《计算机素养课》第 2 集（注册名 bitpair = new BitRow(2)），2026-12-11 导入。造型由 bitrow.js 决定。
import { BitRow } from './bitrow.js';

/** 两位开关：animate(t, { bits: [0..1, 0..1] }) */
export class BitPair extends BitRow {
  constructor() {
    super(2);
  }
}
