# 🏛️ 비서 통합 회의실 · SECRETARY ROOM

예나님 전용 워크스페이스. **회의실(대화) · 릴스 스튜디오 · 핫딜**을 한 화면에서 오가며 쓰는 정적 웹앱입니다.
빌드 도구 없음(순수 HTML/CSS/JS), GitHub Pages + PWA(홈 화면 추가/앱 설치) 지원.

- 배포 주소(예정): https://hotdeal-today.github.io/secretary-room/
- 저장소: `hotdeal-today/secretary-room`

## 구성

| 파일 | 역할 |
| --- | --- |
| `index.html` | 화면 전체(잠금 화면·탭·사이드바·회의실·설정 모달) |
| `assets/style.css` | 다크 테마 스타일 |
| `assets/app.js` | 대화·멤버·잠금·Gemini·Supabase 로직 |
| `manifest.json`, `sw.js`, `icons/` | PWA 설치·오프라인 껍데기 |
| `deploy.sh` | 저장소 생성 → push → Pages 활성화 |

## 기능

### 1. 탭 (한 화면 통합)
- `💬 회의실` · `🎬 릴스 스튜디오`(https://hotdeal-today.github.io/reels-editor/) · `🔥 핫딜`(https://hotdeal-today.github.io/hotdeal/)
- 탭을 바꿔도 회의실 대화는 DOM에 그대로 남아 즉시 복귀합니다. iframe은 처음 열 때만 로드되고, 임베드가 막히면 `새 탭에서 열기` 버튼이 뜹니다.

### 2. 에이전트
기본 멤버 6명: 👑 예나(대장·오너) · 🥒 피클 천재(메인 비서) · 🥒 피클 단단히(보조 비서·데일리/카페) · ✨ 제미나이(무료 API) · 🎨 뮤즈(콘텐츠·카피) · 🔗 키링(링크·정보 보조)
- 멤버를 누르면 입력창에 `@이름 `이 들어가고, ✎로 이름·역할·아바타·상태를 고칠 수 있습니다.
- `＋ 멤버 추가`로 참여자/커스텀 AI를 더할 수 있습니다.
- 모바일에서는 ☰ 로 여는 드로어가 됩니다.

### 3. 대화
- 발신자 이름·역할 배지·시각, `@멘션` 하이라이트, 링크 자동 링크화, ` ```코드``` `/인라인 코드 지원
- 빠른 멘션 칩(`@전체`, `@피클 천재`, `@피클 단단히`, `@제미나이`), Enter 전송 / Shift+Enter 줄바꿈
- 사진 첨부(선택·붙여넣기) — 1000px·JPEG로 자동 압축 후 미리보기

### 4. 제미나이 자동 응답
- `⚙️ 연동 설정 → Gemini API Key`에 무료 키(Google AI Studio)를 넣으면 `@제미나이` 멘션에 실제 REST 호출로 답합니다.
- 기본 `gemini-2.5-flash`, 실패 시 `gemini-2.0-flash`로 자동 재시도. 키는 브라우저 localStorage에만 저장하고 Google 외에는 보내지 않습니다.

### 5. 실시간 DB (Supabase 무료 플랜)
- 설정에서 `Supabase URL` + `Anon Key` 입력, `초기 테이블 SQL` 복사 → Supabase SQL Editor에서 1회 실행
- 미설정이면 localStorage 모드로 즉시 동작(상단 배지: `로컬 모드 (PC·폰 동기화는 설정에서 Supabase 연결)`)
- 연결하면 `messages` 테이블 REST 동기화 + Realtime WebSocket 구독, 실패 시 7초 폴링으로 대체
- JSON 내보내기/가져오기/초기화

### 6. 🔐 접속 잠금
- 잠금 화면(패스코드) 없이는 앱이 열리지 않습니다. 패스코드는 **PBKDF2-SHA256 200,000회 해시**로만 저장.
- `이 기기에서 30일 동안 다시 묻지 않기`(선택), 상단 🔒 버튼으로 즉시 잠금, 1시간 무입력 시 자동 잠금
- 잠금 방식 전환: `간편 패스코드` 또는 `Supabase Auth`(이메일·비밀번호, Supabase URL·Key 필요)
- 패스코드 변경: `⚙️ 연동 설정 → 회의실 잠금`
- ⚠️ 정적 사이트 잠금은 화면 진입을 막는 장치입니다. 데이터까지 확실히 보호하려면 Supabase에서 RLS 정책(`to authenticated`)을 쓰고 `Supabase Auth` 잠금을 사용하세요. SQL 안내문 하단에 주석으로 준비되어 있습니다.

## 배포

```bash
cd work/secretary_room
./deploy.sh          # gh repo create → push → Pages 활성화 → 상태 확인
```

## 패스코드

- 초기 패스코드는 배포할 때 예나님께 따로 알려드립니다(코드에는 해시만 들어 있습니다). 첫 접속 후 `⚙️ 연동 설정 → 회의실 잠금 → 새 패스코드`에서 바꾸세요.
- 잊었을 때: 잠금 화면의 `잠금 초기화` → 기본 코드로 돌아갑니다(대화는 지워지지 않음).
- 코드를 바꾸면 이 기기(localStorage)에만 저장되므로, 폰과 PC에서 각각 한 번씩 바꾸거나 같은 기본 코드를 쓰면 됩니다.
