# 사용자 관리 Workers API

Cloudflare Workers + TypeScript + D1. Google 인증은 Supabase Auth의 `/auth/v1/user` 검증 응답을 사용합니다. D1에는 Supabase 사용자 ID, 공개 8자리 번호, 잔액, 생성 시각만 저장합니다.

```powershell
npm ci
Copy-Item .dev.vars.example .dev.vars
# .dev.vars의 Supabase URL과 publishable key를 직접 설정
npm run db:migrate:local
npm run dev
```

검증: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`.

`build`는 `wrangler deploy --dry-run`이며 업로드하지 않습니다. `db:migrate:local`은 로컬 DB만 변경합니다. `wrangler.jsonc`의 DB ID는 로컬용 자리표시자입니다. 원격 DB 생성·마이그레이션은 사용자 확인 후 수행해야 합니다.

API: 인증 필수 `GET /api/users/me`, 멱등 초기화 `POST /api/users/me/bootstrap`. body의 사용자 ID나 잔액은 사용하지 않습니다. 두 API 모두 `Authorization: Bearer <Supabase access token>`을 요구합니다.

설정 메뉴·원격 전환·테스트 한계는 [사용자 관리 E2E 안내](../docs/USER_MANAGEMENT_E2E.md)를 참고하세요.
