#!/bin/bash
# 用法：bash scripts/compress-textures.sh <Poly Haven 原图目录>
# 原图目录放未重压的 1K JPEG，文件名与 public/textures/ 一致。
# 每次都从原图读，输出到 public/textures/。颜色 72、法线 85、ARM 和粗糙度 70。
set -euo pipefail
shopt -s nullglob

if [[ $# -ne 1 ]]; then
  echo "用法：bash scripts/compress-textures.sh <Poly Haven 原图目录>" >&2
  exit 1
fi

source_dir=$(cd -- "$1" && pwd -P)
target_dir=$(cd -- "$(dirname -- "$0")/../public/textures" && pwd -P)
if [[ "$source_dir" -ef "$target_dir" ]]; then
  echo "请从独立的原图目录读取，避免重复压缩。" >&2
  exit 1
fi

work_dir=$(mktemp -d "$target_dir/.compress.XXXXXX")
cleanup() {
  for output in "$work_dir"/*.jpg; do
    rm -- "$output"
  done
  rmdir -- "$work_dir"
}
trap cleanup EXIT

before_total=0
after_total=0
for source in "$source_dir"/*.jpg; do
  name=${source##*/}
  case "$name" in
    *_diff.jpg) quality=72 ;;
    *_nor.jpg) quality=85 ;;
    *_arm.jpg|*_rough.jpg|*_roughness.jpg) quality=70 ;;
    *) continue ;;
  esac
  if [[ ! -f "$source" || -L "$source" ]]; then
    echo "请提供原始文件：$source" >&2
    exit 1
  fi

  output="$work_dir/$name"
  sips -s format jpeg -s formatOptions "$quality" "$source" --out "$output" >/dev/null
  before=$(stat -f %z "$source")
  after=$(stat -f %z "$output")
  # 有的原图本来就压得很狠，按这个质量重编码反而变大（画质还更差），这种保留原图
  if [[ "$after" -ge "$before" ]]; then
    cp -- "$source" "$output"
    after=$before
  fi
  before_total=$((before_total + before))
  after_total=$((after_total + after))
  printf '%s\t%s\t%s\n' "$name" "$before" "$after"
done

if [[ "$before_total" -eq 0 ]]; then
  echo "原图目录里没有可压缩的 JPEG 贴图。" >&2
  exit 1
fi

# 所有图都压好后再逐张换上。同一批原图重跑，结果一样的文件不必重写。
for output in "$work_dir"/*.jpg; do
  target="$target_dir/${output##*/}"
  if ! cmp -s "$output" "$target"; then
    mv -f -- "$output" "$target"
  fi
done
printf '合计（字节）\t%s\t%s\n' "$before_total" "$after_total"
