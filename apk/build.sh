#!/bin/sh
# Сборка APK. Папка проекта лежит в iCloud («Рабочий стол»), а iCloud плодит копии
# «файл 2» из быстро перезаписываемых файлов сборки — поэтому собираем вне iCloud,
# в ~/Library/Caches/socialtype-apk, а готовый APK кладём в apk/dist/.
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
SITE=$(cd "$HERE/.." && pwd)
B="$HOME/Library/Caches/socialtype-apk"
: "${JAVA_HOME:=/Applications/Android Studio.app/Contents/jbr/Contents/Home}"
: "${ANDROID_HOME:=$HOME/Library/Android/sdk}"
export JAVA_HOME ANDROID_HOME
mkdir -p "$B" "$HERE/dist"
rsync -a --delete --exclude node_modules --exclude www --exclude dist \
  --exclude android/app/build --exclude android/build --exclude android/.gradle \
  --exclude android/app/src/main/assets/public --exclude android/local.properties "$HERE/" "$B/"
cd "$B"
# пакеты ставим заново, когда поменялся package-lock.json (например, добавили плагин)
LOCK=$(shasum package-lock.json | cut -d' ' -f1)
if [ ! -d node_modules/@capacitor/android ] || [ "$(cat node_modules/.lock-sha 2>/dev/null)" != "$LOCK" ]; then
  npm ci --silent && echo "$LOCK" > node_modules/.lock-sha
fi
SITE="$SITE" node copy-web.mjs
npx cap sync android
echo "sdk.dir=$ANDROID_HOME" > android/local.properties
cd android
./gradlew "${1:-assembleDebug}" --console=plain -q
for f in app/build/outputs/apk/*/*.apk; do cp "$f" "$HERE/dist/SocialType-$(basename "$(dirname "$f")").apk"; done
ls -la "$HERE/dist"
