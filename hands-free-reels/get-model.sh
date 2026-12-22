#!/bin/sh
# Downloads the offline English speech model into the app's assets.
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
