# DayUp

DayUp은 매일의 생활 습관, 목표, 감정과 일기를 관리하고 주간·월간·연간 성취를 분석하는 개인 성장 서비스입니다.

## 로컬 개발

```bash
npm install
npm run dev
npm run dev:worker
npm run db:migrate
```

프론트는 `http://localhost:5173`, Worker API는 `http://localhost:8787`에서 실행됩니다.

## Cloudflare 설정

```bash
npx wrangler login
npx wrangler d1 create dayup-db
npx wrangler r2 bucket create dayup-photos
```

생성된 D1의 실제 `database_id`를 `wrangler.toml`에 설정한 뒤 마이그레이션을 적용합니다.

```bash
npm run db:migrate
npm run db:remote
npm run dev:worker
```

`APP_URL`은 프론트엔드의 공개 URL로 설정합니다.
비밀키와 운영 인증 정보는 Cloudflare Secrets 또는 `.dev.vars`로 관리하고 소스 코드에 저장하지 않습니다.

## 운영 배포

```bash
npm run build
npx wrangler pages deploy dist
npx wrangler deploy
```

운영에서는 프론트와 Worker가 `/api/*` 경로로 같은 도메인 또는 인증 쿠키가 허용되는 도메인에서 동작하도록 라우팅합니다.

## Google Analytics

측정 ID `G-ENNZ7BV7RY`가 연결되어 있습니다.
일기 본문, 감정 내용, 목표 문구 등 개인 기록은 전송하지 않습니다.
