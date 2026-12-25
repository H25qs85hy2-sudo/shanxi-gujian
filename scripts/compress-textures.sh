#!/bin/bash
# 用法：bash scripts/compress-textures.sh <Poly Haven 原图目录>（要装 ffmpeg，带 libwebp）
# 原图目录放未重压的 1K JPEG（<名字>_diff.jpg、_nor.jpg、_arm.jpg）。每次都从原图读，输出 WebP 到 public/textures/。
# 质量：颜色 80、法线 88、ARM 80；两种灰泥墙反差小，这个质量会把细颗粒磨平，用 96（红墙颜色图 88）；木纹的法线、ARM 用 92。法线、ARM 和两张地面颜色图（dry_ground_01、brick_floor_003）缩到 512×512，其余颜色图 1024。
# 另做缩小的一套，输出到 public/textures/small/：木纹颜色图 512×512（檐下、殿内离镜头最近），其余 256×256。
# 模型先用缩小的一套露出来，再在后台换成大的；地图名片的小窗只用缩小的（src/roof/textures.ts）。
# 原图在仓库历史里：git show d1f12ef^:public/textures/<文件名>.jpg
set -euo pipefail
shopt -s nullglob

if [[ $# -ne 1 ]]; then
  echo "用法：bash scripts/compress-textures.sh <Poly Haven 原图目录>" >&2
  exit 1
fi

source_dir=$(cd -- "$1" && pwd -P)
target_dir=$(cd -- "$(dirname -- "$0")/../public/textures" && pwd -P)
work_dir=$(mktemp -d "$target_dir/.compress.XXXXXX")
cleanup() {
  for output in "$work_dir"/*.webp "$work_dir"/small/*.webp; do
    rm -- "$output"
  done
  rmdir -- "$work_dir/small"
  rmdir -- "$work_dir"
}
mkdir -- "$work_dir/small"
trap cleanup EXIT

encode() { # 原图 边长 质量 输出
  ffmpeg -y -loglevel error -i "$1" -vf "scale=$2:$2:flags=lanczos" -c:v libwebp -quality "$3" -compression_level 6 "$4"
}

count=0
for source in "$source_dir"/*.jpg; do
  name=$(basename -- "$source" .jpg)
  case "$name" in
    *_nor) quality=88 ;;
    *_diff|*_arm) quality=80 ;;
    *) continue ;;
  esac
  case "$name" in
    red_plaster_weathered_diff) quality=88 ;;
    plastered_wall_04_*|red_plaster_weathered_*) quality=96 ;;
    rough_wood_nor|rough_wood_arm) quality=92 ;;
  esac
  case "$name" in
    *_nor|*_arm|dry_ground_01_diff|brick_floor_003_diff) size=512 ;;
    *) size=1024 ;;
  esac
  case "$name" in
    rough_wood_diff) small=512 ;;
    *) small=256 ;;
  esac
  encode "$source" "$size" "$quality" "$work_dir/$name.webp"
  encode "$source" "$small" "$quality" "$work_dir/small/$name.webp"
  printf '%s\t%s\t%s\n' "$name" "$(stat -f %z "$work_dir/$name.webp")" "$(stat -f %z "$work_dir/small/$name.webp")"
  count=$((count + 1))
done

if [[ "$count" -eq 0 ]]; then
  echo "原图目录里没有可压缩的 JPEG 贴图。" >&2
  exit 1
fi

# 所有图都压好后再逐张换上，内容没变的不重写
mkdir -p -- "$target_dir/small"
for output in "$work_dir"/*.webp "$work_dir"/small/*.webp; do
  target="$target_dir/${output#"$work_dir"/}"
  cmp -s "$output" "$target" || mv -f -- "$output" "$target"
done
