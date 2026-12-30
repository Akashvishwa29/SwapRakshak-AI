#!/bin/sh
set -eu
cd "$(dirname "$0")"
npm ci --no-audit --no-fund
for spec in Xenova/whisper-small onnx-community/Qwen2.5-0.5B-Instruct; do
 case "$spec" in Xenova*) files="preprocessor_config.json onnx/encoder_model_quantized.onnx onnx/decoder_model_merged_quantized.onnx";; *) files="onnx/model_q4.onnx";; esac
 for f in config.json tokenizer.json tokenizer_config.json generation_config.json $files; do
 target="models/$spec/$f"
 mkdir -p "$(dirname "$target")"
 if [ ! -s "$target" ]; then
 curl -fsSL --retry 3 "https://huggingface.co/$spec/resolve/main/$f" -o "$target.tmp"
 mv "$target.tmp" "$target"
 fi
 done
done
