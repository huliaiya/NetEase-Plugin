#!/system/bin/sh
# 在 root 的 Android 手机上执行，扫描网易大神（极速版/普通版）私有目录里的 token。
# 用法：adb shell 'sh /sdcard/find_token.sh' 或手机终端直接 sh 这个文件。
# 只做读取和 grep，不修改任何文件。

PKG_LITE="com.netease.godlikelite"
PKG_FULL="com.netease.gl"

for PKG in "$PKG_LITE" "$PKG_FULL"; do
  DIR="/data/data/$PKG"
  echo "============================================================"
  echo "包: $PKG"
  if [ ! -d "$DIR" ]; then
    echo "  目录不存在（可能没装，或路径是 /data/user/0/）"
    DIR="/data/user/0/$PKG"
  fi
  [ -d "$DIR" ] || { echo "  跳过"; continue; }

  echo "--- shared_prefs 里搜 token/uid/device ---"
  grep -rEia 'gl[-_]?token|token|gl[-_]?uid|deviceid|userkey|ticket' \
    "$DIR/shared_prefs" "$DIR/files" 2>/dev/null \
    | grep -viE 'default|null|false|http' \
    | head -40

  echo "--- databases 文件列表 ---"
  ls -la "$DIR/databases" 2>/dev/null | head -30

  echo "--- databases 里搜 token（strings） ---"
  for db in "$DIR"/databases/*; do
    [ -f "$db" ] || continue
    strings "$db" 2>/dev/null | grep -iE 'gl-token|glToken|gl_uid|deviceid|token' | head -20
  done
done

echo "============================================================"
echo "完成。把输出里带 token 的行发我（真实值可打码，我要看键名和长度）。"
