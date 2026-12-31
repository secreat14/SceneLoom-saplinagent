# 随 macOS 安装包分发的 ffmpeg / Bundled ffmpeg

只有 macOS 安装包（dmg）里带 ffmpeg 和 ffprobe，位置是 `.runtime/tools/ffmpeg/`；源码仓库不带。
ffmpeg 9.0.1 用 `--enable-gpl --enable-version3` 编译（Homebrew 构建），整体按 **GPL-3.0-or-later** 分发，许可全文见 `COPYING.GPLv3.txt`。
程序本身没有改动，只把动态库的查找路径改成随包目录并重新做了 ad-hoc 签名。它作为独立程序被调用，不和本应用的代码链接。

Only the macOS installer (dmg) contains ffmpeg and ffprobe, in `.runtime/tools/ffmpeg/`. ffmpeg 9.0.1 is a Homebrew build configured with `--enable-gpl --enable-version3` and is distributed as a whole under GPL-3.0-or-later. The programs are unmodified except for library search paths and an ad-hoc signature, and run as separate processes.

对应的源码（官方地址，2026-12-31 核对可以访问） / Corresponding source (official addresses, checked 2026-12-31):

| 组件 | 版本 | 许可 | 源码 |
| --- | --- | --- | --- |
| FFmpeg | 9.0.1 | GPL-3.0-or-later（本构建） | https://ffmpeg.org/releases/ffmpeg-9.0.1.tar.xz |
| x264 | r3222 | GPL-2.0-or-later | https://code.videolan.org/videolan/x264 |
| x265 | 4.3 | GPL-2.0-or-later | https://github.com/Multicorewareinc/x265/releases/tag/4.3 |
| LAME | 4.0 | LGPL-2.0-or-later | https://downloads.sourceforge.net/project/lame/lame/4.0/lame-4.0.tar.gz |
| mpg123 | 1.33.7 | LGPL-2.1-only | https://www.mpg123.de/download/mpg123-1.33.7.tar.bz2 |
| libvpx | 1.17.0 | BSD-3-Clause | https://github.com/webmproject/libvpx/archive/refs/tags/v1.17.0.tar.gz |
| Opus | 1.6.1 | BSD-3-Clause | https://ftp.osuosl.org/pub/xiph/releases/opus/opus-1.6.1.tar.gz |
| dav1d | 1.5.4 | BSD-2-Clause | https://code.videolan.org/videolan/dav1d/-/archive/1.5.4/dav1d-1.5.4.tar.bz2 |
| SVT-AV1 | 4.2.0 | BSD-3-Clause | https://gitlab.com/AOMediaCodec/SVT-AV1/-/archive/v4.2.0/SVT-AV1-v4.2.0.tar.bz2 |
| VMAF | 3.2.1 | BSD-2-Clause-Patent | https://github.com/Netflix/vmaf/archive/refs/tags/v3.2.1.tar.gz |
| OpenSSL | 3.6.4 | Apache-2.0 | https://github.com/openssl/openssl/releases/download/openssl-3.6.4/openssl-3.6.4.tar.gz |
| XZ Utils (liblzma) | 5.8.4 | 0BSD | https://github.com/tukaani-project/xz/releases/download/v5.8.4/xz-5.8.4.tar.gz |

构建配方 / Build recipe: https://github.com/Homebrew/homebrew-core （Formula `ffmpeg` 9.0.1）。
