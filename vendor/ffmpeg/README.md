# ffmpeg(浏览器版)

「音频转换」页面用的转换引擎,来自 npm 包 `@ffmpeg/core` 0.13.0(`dist/umd/ffmpeg-core.js` 和 `ffmpeg-core.wasm`,未改动)。

- 项目:https://github.com/ffmpegwasm/ffmpeg.wasm
- 许可:GPL-2.0-or-later(其中包含 x264、LAME 等编码器)。分发带有这两个文件的插件时需要遵守 GPL 的要求。
- 升级:`npm pack @ffmpeg/core`,解包后把上面两个文件覆盖过来。
