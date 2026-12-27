#!/bin/sh
# dist/kseft.html -> dist/kseft.apk with the bare SDK tools (no Gradle, no downloads)
set -e
cd "$(dirname "$0")"
SDK="${ANDROID_HOME:?ANDROID_HOME is not set}"
BT="$SDK/build-tools/$(ls "$SDK/build-tools" | sort -V | tail -1)"
JAR="$SDK/platforms/$(ls "$SDK/platforms" | grep -E '^android-[0-9]+$' | sort -V | tail -1)/android.jar"
OUT=../dist/apk
CODE="${VERSION_CODE:-1}"

rm -rf "$OUT"
mkdir -p "$OUT/assets" "$OUT/classes" "$OUT/dex"
cp ../dist/kseft.html "$OUT/assets/index.html"
cp -r ../dist/radio "$OUT/assets/radio"
cp -r ../dist/voice "$OUT/assets/voice"

"$BT/aapt2" compile --dir res -o "$OUT/res.zip"
"$BT/aapt2" link -o "$OUT/unsigned.apk" -I "$JAR" --manifest AndroidManifest.xml -A "$OUT/assets" \
  --min-sdk-version 24 --target-sdk-version 34 --version-code "$CODE" --version-name "1.0.$CODE" "$OUT/res.zip"
javac -encoding utf-8 -nowarn -source 8 -target 8 -classpath "$JAR" -d "$OUT/classes" java/cz/kseft/app/MainActivity.java
"$BT/d8" --release --min-api 24 --lib "$JAR" --output "$OUT/dex" $(find "$OUT/classes" -name '*.class')
(cd "$OUT/dex" && zip -q ../unsigned.apk classes.dex)
"$BT/zipalign" -f -p 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"
# the key only marks sideloaded builds as the same app, so updates keep the saved game
"$BT/apksigner" sign --ks sideload.keystore --ks-pass pass:android --key-pass pass:android \
  --ks-key-alias kseft --out ../dist/kseft.apk "$OUT/aligned.apk"
"$BT/apksigner" verify ../dist/kseft.apk
ls -l ../dist/kseft.apk
