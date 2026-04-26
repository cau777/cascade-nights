#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 1 ]]; then
  echo "Usage: $0 <apk-path>"
  exit 1
fi

APK_PATH="$1"
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

if [[ ! -f "$APK_PATH" ]]; then
  echo "APK not found: $APK_PATH"
  exit 1
fi

if command -v adb >/dev/null 2>&1; then
  ADB_BIN="$(command -v adb)"
else
  SDK_CANDIDATES=()
  if [[ -n "${ANDROID_HOME:-}" ]]; then
    SDK_CANDIDATES+=("$ANDROID_HOME")
  fi
  if [[ -n "${ANDROID_SDK_ROOT:-}" ]]; then
    SDK_CANDIDATES+=("$ANDROID_SDK_ROOT")
  fi
  SDK_CANDIDATES+=("$HOME/Android/Sdk" "$HOME/Library/Android/sdk")

  ADB_BIN=""
  for sdk in "${SDK_CANDIDATES[@]}"; do
    if [[ -x "$sdk/platform-tools/adb" ]]; then
      ADB_BIN="$sdk/platform-tools/adb"
      break
    fi
  done

  if [[ -z "$ADB_BIN" ]]; then
    echo "adb not found. Add platform-tools to PATH or install Android SDK platform-tools."
    exit 1
  fi
fi

DEVICE_LINES="$("$ADB_BIN" devices | tail -n +2)"
if echo "$DEVICE_LINES" | grep -q 'unauthorized'; then
  echo "ADB device is unauthorized."
  echo "On phone: accept the USB debugging prompt."
  echo "If no prompt appears: revoke USB debugging authorizations, reconnect cable, then run:"
  echo "  $ADB_BIN kill-server && $ADB_BIN start-server"
  exit 1
fi

if ! echo "$DEVICE_LINES" | grep -q 'device$'; then
  echo "No authorized Android device found."
  echo "Connect the phone (or start an emulator), then run:"
  echo "  $ADB_BIN devices"
  exit 1
fi

"$ADB_BIN" install -r "$APK_PATH"
