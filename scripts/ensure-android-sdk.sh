#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ANDROID_DIR="$ROOT_DIR/android"

if [[ ! -d "$ANDROID_DIR" ]]; then
  echo "android directory not found at $ANDROID_DIR"
  exit 1
fi

resolve_sdk_dir() {
  if [[ -n "${ANDROID_HOME:-}" && -d "$ANDROID_HOME" ]]; then
    printf '%s' "$ANDROID_HOME"
    return 0
  fi

  if [[ -n "${ANDROID_SDK_ROOT:-}" && -d "$ANDROID_SDK_ROOT" ]]; then
    printf '%s' "$ANDROID_SDK_ROOT"
    return 0
  fi

  if [[ -d "$HOME/Android/Sdk" ]]; then
    printf '%s' "$HOME/Android/Sdk"
    return 0
  fi

  if [[ -d "$HOME/Library/Android/sdk" ]]; then
    printf '%s' "$HOME/Library/Android/sdk"
    return 0
  fi

  return 1
}

SDK_DIR="$(resolve_sdk_dir || true)"
if [[ -z "$SDK_DIR" ]]; then
  echo "Android SDK not found. Set ANDROID_HOME or ANDROID_SDK_ROOT, or install SDK at ~/Android/Sdk."
  exit 1
fi

LOCAL_PROPERTIES="$ANDROID_DIR/local.properties"
printf 'sdk.dir=%s\n' "$SDK_DIR" > "$LOCAL_PROPERTIES"

echo "Wrote $LOCAL_PROPERTIES"
echo "Using Android SDK: $SDK_DIR"
