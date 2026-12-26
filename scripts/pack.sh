#!/bin/bash
# 打包成可以安装 / 发给别人的干净版本:只带插件运行需要的文件,不带测试、页面样本、说明文档和 git 记录。
#   bash scripts/pack.sh
# 结果:dist/sfx-collector/(可在 chrome://extensions「加载已解压的扩展程序」)和 dist/sfx-collector-<版本>.zip
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION=$(python3 -c "import json;print(json.load(open('manifest.json'))['version'])")
OUT=dist/sfx-collector
rm -rf dist
mkdir -p "$OUT"
# 运行需要的只有这些
cp manifest.json background.js common.js popup.html "$OUT/"
cp -R sites tools vendor "$OUT/"
mkdir -p "$OUT/icons" && cp icons/*.png "$OUT/icons/" && cp -R icons/sites "$OUT/icons/"
find "$OUT" -name '.DS_Store' -delete
(cd dist && zip -qr "sfx-collector-$VERSION.zip" sfx-collector)
echo "已打包 $VERSION:"
du -sh "$OUT" "dist/sfx-collector-$VERSION.zip"
