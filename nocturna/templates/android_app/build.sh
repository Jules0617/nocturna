#!/usr/bin/env bash
# Génération de l'APK — projet Nocturna
# Prérequis : Android SDK (ANDROID_HOME) + JDK 17
set -e
if [ ! -f gradlew ]; then
  echo "→ Gradle wrapper absent : génération via 'gradle wrapper' (gradle 8+ requis)"
  gradle wrapper --gradle-version 8.7
fi
./gradlew assembleDebug
echo "✅ APK debug : app/build/outputs/apk/debug/app-debug.apk"
