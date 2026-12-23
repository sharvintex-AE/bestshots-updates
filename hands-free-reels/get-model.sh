#!/bin/sh
# Downloads the offline speech and voice-matching models into the app's assets.
set -e
cd "$(dirname "$0")"
NAME=vosk-model-small-en-us-0.15
DEST=app/src/main/assets/model
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
curl -fL "https://alphacephei.com/vosk/models/$NAME.zip" -o "$TMP/model.zip"
unzip -q "$TMP/model.zip" -d "$TMP"
rm -rf "$DEST"
mkdir -p "$(dirname "$DEST")"
mv "$TMP/$NAME" "$DEST"
# The app unpacks the model again only when this id changes.
echo "$NAME" > "$DEST/uuid"
echo "Model ready in $DEST"

# Tells voices apart: CAM++ from 3D-Speaker (Apache 2.0).
VOICE=app/src/main/assets/voice.onnx
curl -fL "https://huggingface.co/csukuangfj/speaker-embedding-models/resolve/main/3dspeaker_speech_campplus_sv_zh_en_16k-common_advanced.onnx" -o "$TMP/voice.onnx"
echo "53cab20ba8f2eb2f6e2d89ecc18e88ef3222169b61b4419cbc13666744a4574b  $TMP/voice.onnx" | sha256sum -c -
mv "$TMP/voice.onnx" "$VOICE"
echo "Model ready in $VOICE"
