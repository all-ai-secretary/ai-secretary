#!/usr/bin/env bash
# 비서 통합 회의실 · 배포 스크립트
#   gh repo create hotdeal-today/secretary-room → push → GitHub Pages 활성화 → 상태 확인
set -euo pipefail

OWNER_REPO="all-ai-secretary/ai-secretary"
BRANCH="main"
cd "$(dirname "$0")"

echo "▶ 1/5 폴더 확인"
FILES=(index.html manifest.json sw.js assets/style.css assets/app.js icons/icon-192.png icons/icon-512.png)
for f in "${FILES[@]}"; do
  [ -f "$f" ] || { echo "✗ 빠진 파일: $f"; exit 1; }
done

echo "▶ 2/5 git 준비"
if [ ! -d .git ]; then
  git init -q
fi
git symbolic-ref -q HEAD >/dev/null 2>&1 || true
git checkout -q -B "$BRANCH"
git add -A
git -c user.name="hotdeal-today" -c user.email="hotdeal-today@users.noreply.github.com" \
    commit -q -m "비서 통합 회의실 (SECRETARY ROOM) 초기 배포" || echo "  (변경 없음)"
git branch -M "$BRANCH"

echo "▶ 3/5 저장소 확인/생성"
if gh repo view "$OWNER_REPO" >/dev/null 2>&1; then
  echo "  이미 있음: $OWNER_REPO"
else
  gh repo create "$OWNER_REPO" --public --description "비서 통합 회의실 (SECRETARY ROOM)" \
    || { echo "✗ 저장소 생성 실패 (GitHub 앱 권한). 예나님이 GitHub에서 빈 저장소를 만들면 다시 실행하세요."; exit 1; }
fi

echo "▶ 4/5 push"
git remote remove origin 2>/dev/null || true
git remote add origin "https://github.com/${OWNER_REPO}.git"
git push -u origin "$BRANCH" -f

echo "▶ 5/5 Pages 활성화 + 상태 확인"
if ! gh api "repos/${OWNER_REPO}/pages" >/dev/null 2>&1; then
  printf '{"source":{"branch":"%s","path":"/"}}' "$BRANCH" \
    | gh api -X POST "repos/${OWNER_REPO}/pages" --input - >/dev/null \
    || echo "  (Pages 이미 켜져 있거나 콘솔에서 켜야 합니다)"
fi

for i in $(seq 1 24); do
  STATUS=$(gh api "repos/${OWNER_REPO}/pages" --jq .status 2>/dev/null || echo "unknown")
  echo "  Pages 상태: $STATUS"
  [ "$STATUS" = "built" ] && break
  sleep 10
done

echo "✔ https://all-ai-secretary.github.io/ai-secretary/"
