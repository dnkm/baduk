# 바둑 v2 (Cloudflare 올인원)

아이패드에서 아빠와 마주보고/원격으로 크게 두는 미니멀 바둑판 PWA입니다.

## 구성
- **정적 PWA (`public/`)**: 19×19 비자나무 바둑판, 접바둑(호선~9점), 터치 드래그 미리보기, 무르기, 소리
- **평생 로그 기록실 (`schema.sql` + `/api/games`)**: Cloudflare D1(SQLite)에 승패, 집 차이, 치수, 수순, 메모 영구 저장
- **원격 대국 (`src/worker.js` `GameRoom` DO)**: Cloudflare Durable Objects + WebSocket(Hibernation API) 실시간 동기화

## Cloudflare 배포 (3분)
```bash
# 1) D1 데이터베이스 생성 후 출력된 database_id를 wrangler.jsonc에 입력
npx wrangler d1 create baduk-logs

# 2) 테이블 생성
npx wrangler d1 execute baduk-logs --remote --file=./schema.sql

# 3) 배포
npx wrangler deploy
```

배포 후 아이패드 **Safari**에서 주소 접속 → **공유** → **홈 화면에 추가**로 웹앱 설치.
원격 대국은 `?room=dad`처럼 같은 방 코드로 두 사람이 접속하면 바로 동기화됩니다.
