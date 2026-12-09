#!/usr/bin/env bash
# RUITOO 视频流水线一键入口（包装 pipeline.py）
# 用法: bash pipeline/run.sh script --sid S002 --persona P6 --scene S7 --product "M5 Pro"
cd "$(dirname "$0")/.."
python3 pipeline/pipeline.py "$@"
