#!/bin/sh
# ブラウザを使う検査・プレイテストの「順番待ち」。
# 何人もが同じ機械で同時にボットを走らせると、fps とタップの時刻がくるう（tools/playtest/README.md「並列」）。
#
#   tools/playtest/slot.sh shared <コマンド…>   録画なしの実行。ほかの shared とは同時に走ってよい
#   tools/playtest/slot.sh excl   <コマンド…>   録画つき・fps や連写（演出）を評価する実行。1本だけで走る
#
# excl は待っている間、新しい shared を先に行かせない（待ちぼうけにならない）。
# ロックはリポジトリの外（KG_LOCK_DIR、既定 /tmp/kg-locks）に置く。
mode="$1"
if [ "$mode" != "shared" ] && [ "$mode" != "excl" ]; then
  echo "使い方: $0 shared|excl <コマンド…>" >&2
  exit 2
fi
shift
dir="${KG_LOCK_DIR:-/tmp/kg-locks}"
mkdir -p "$dir" || exit 2
exec 8>"$dir/gate.lock" 9>"$dir/main.lock"
flock -x 8
if [ "$mode" = "excl" ]; then flock -x 9; else flock -s 9; fi
flock -u 8
exec 8>&-
"$@"
