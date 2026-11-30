# 사용자 관리 E2E — 설정 및 검증 안내

## 구현과 현재 검증 범위

기존 React/TypeScript/Vite와 폴더폰 꾸미기를 유지하고 Google/Supabase 로그인, Workers 사용자 API, D1 사용자 생성·조회, 8자리 번호·0알 표시를 연결했다. 세션 복원, 401 갱신 후 1회 재시도, 오류 안내, 로그아웃과 늦은 응답 차단을 포함한다.

**로컬 자동 테스트를 통과했다. 실제 Supabase 설정 조회는 HTTP 200을 반환했으며 Google 제공업체 비활성화로 OAuth 진입 요청은 HTTP 400을 반환했다. 실제 Google 계정 로그인과 원격 D1 연결은 미검증이다.** 원격 DB 생성, 원격 마이그레이션, Worker 배포는 실행하지 않았다. `.env.local`과 `.dev.vars`에 실제 값을 대신 입력하지 않았다.

- 백엔드 테스트: 실제 로컬 D1 엔진 사용, Supabase 검증 HTTP 응답만 테스트 대역 사용. 토큰 검증 거부 응답을 모사하므로 실제 Google/서명 검증을 수행했다는 의미가 아니다.
- 브라우저 테스트: 실제 Supabase JS SDK와 React UI를 실행하되 Supabase 및 API HTTP 응답은 테스트 대역 사용.
- Wrangler 로컬 마이그레이션 실행. 프론트엔드 빌드와 Worker dry-run 빌드 실행. 원격 접속이 없는 검증이다.

검증 결과:

| 항목 | 결과 |
| --- | --- |
| frontend 타입검사 / ESLint / `npm run build` | 통과 |
| backend 타입검사 / ESLint / `npm run build` (dry-run) | 통과 |
| backend `npm test` | 11개 통과: 실제 로컬 D1, 인증 응답 테스트 대역 |
| frontend `npm test` (Edge headless) | 15개 통과: PKCE·세션·계정 전환·갱신·오류·꾸미기·현지 시각·기존 스티커 초안 복원 |
| `npm run db:migrate:local` | `0001_create_users.sql` 적용 성공 |
| 실제 `wrangler dev` HTTP 확인 | 미인증 GET 401, 허용 Origin OPTIONS 204 |
| 실제 Google / Supabase 토큰 / 원격 D1 | 설정·원격 작업 확인 대기, 미검증 |

## 1. Supabase 프로젝트 준비

1. [Supabase Dashboard](https://supabase.com/dashboard) → 조직 선택 → **New project**. 기존 테스트 프로젝트가 있으면 선택한다.
2. 프로젝트 상단 **Connect**에서 Project URL과 **Publishable key**(`sb_publishable_...`)를 확인한다. 또는 **Project Settings → API Keys**에서 publishable key를 확인한다.
3. **Authentication → Sign In / Providers → Google**을 연다. UI 버전에 따라 Providers가 Authentication 아래 바로 보일 수 있다. Google 설정의 **Callback URL**을 복사한다. 기본 형식은 `https://<project-ref>.supabase.co/auth/v1/callback`이다.
4. Google Cloud 설정 후 이 페이지에 Client ID·Client Secret을 입력하고 Google provider를 활성화한다.
5. 같은 Providers 화면에서 Email 등 다른 로그인 제공자와 Anonymous sign-in은 비활성화한다. Google로 신규 사용자가 등록될 수 있도록 **Allow new users to sign up**은 활성 상태를 유지한다.
6. **Authentication → URL Configuration**:
   - 로컬 개발의 **Site URL**: `http://localhost:5173/`
   - **Redirect URLs → Add URL**: `http://localhost:5173/`
   - 배포 후 실제 프론트엔드 HTTPS 루트 URL도 추가하고 Site URL을 운영 주소로 변경한다.
   - 로컬 접속 주소는 `localhost`로 통일한다. `127.0.0.1`은 별도 Origin이므로 혼용하지 않는다.

Supabase는 인증 계정을 관리한다. 서비스용 `users` 테이블은 Supabase SQL Editor에 생성하지 않고 D1에 생성한다. Secret key/service-role key는 이 구현에 필요하지 않다. [키 설정 공식 문서](https://supabase.com/docs/guides/getting-started/api-keys)

## 2. Google Cloud 설정

1. [Google Cloud Console](https://console.cloud.google.com/)에서 프로젝트를 선택하거나 만든다.
2. **Google Auth Platform → Branding**: 앱 이름, 사용자 지원 이메일, 개발자 연락처를 설정한다. 최초 화면이라면 **Get started**부터 진행한다.
3. **Audience**: 일반 Google 계정 테스트는 **External**을 선택한다. **Testing** 상태라면 **Test users → Add users**에서 실제 테스트할 Google 이메일을 추가한다.
4. **Data Access → Add or remove scopes**: `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile`을 사용한다. 다른 Google API 권한은 추가하지 않는다.
5. **Clients → Create client → Web application**:
   - 이름 예: `retro-flipphone-web-dev`
   - **Authorized JavaScript origins**: `http://localhost:5173`
   - **Authorized redirect URIs**: Supabase에서 복사한 `https://<project-ref>.supabase.co/auth/v1/callback`
6. 생성된 Client ID와 Client Secret을 Supabase의 Google provider 설정에 입력하고 저장한다.

Google → Supabase 반환 주소와 Supabase → 우리 프론트엔드 반환 주소는 서로 다르다. Google redirect URI에 `localhost:5173`이나 Worker URL을 넣지 않는다. Client Secret은 Supabase 설정 화면에만 입력하며 코드·채팅에 넣지 않는다. [Google 로그인 공식 문서](https://supabase.com/docs/guides/auth/social-sign-in/auth-google)

## 3. 로컬 환경 설정과 실행

Node.js 24 환경에서 검증했다. 두 터미널에서 다음 순서대로 실행한다. 이미 설정 파일이 있다면 덮어쓰지 말고 기존 값을 확인한다.

터미널 A — 저장소 루트에서:

```powershell
cd backend
npm ci
Copy-Item .dev.vars.example .dev.vars
```

`backend/.dev.vars`를 편집한다:

```dotenv
SUPABASE_URL="https://실제프로젝트.supabase.co"
SUPABASE_PUBLISHABLE_KEY="실제 sb_publishable_ 공개키"
ALLOWED_ORIGINS="http://localhost:5173"
```

```powershell
npm run db:migrate:local
npm run dev
```

터미널 B — 저장소 루트에서:

```powershell
cd frontend
npm ci
Copy-Item .env.example .env.local
```

`frontend/.env.local`을 편집한다:

```dotenv
VITE_SUPABASE_URL=https://실제프로젝트.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=실제 sb_publishable_ 공개키
VITE_API_BASE_URL=http://localhost:8787
```

```powershell
npm run dev -- --host localhost --port 5173 --strictPort
```

브라우저에서 `http://localhost:5173/`를 연다. 환경 파일을 바꾸면 해당 개발 서버를 재시작한다. 로컬 D1만 쓸 때는 Cloudflare 계정 로그인이나 원격 DB 생성이 필요하지 않다. Google 로그인에는 인터넷과 위 Supabase/Google 설정이 필요하다.

`.env*`, `.dev.vars*`, `.wrangler/`는 Git에서 제외한다. 예제 파일만 커밋한다. Publishable key는 브라우저용 공개 설정이며, 관리자 비밀 키와 다르다.

## 4. Cloudflare 원격 연결 — 실행 전 사용자 확인 필요

**아래는 준비된 실행 절차이며 아직 실행하지 않았다.** 대상 계정, DB 이름/ID, Worker 이름, 적용 SQL을 확인받은 다음 진행한다.

예정 이름: D1 `retro-flipphone-dev`, Worker `retro-flipphone-api-dev`. 신규 테스트 DB에 `migrations/0001_create_users.sql` 하나를 적용한다. `users` 테이블을 생성하며 기존 테이블을 삭제하거나 덮어쓰는 SQL은 없다. 기존 DB를 사용할 경우 스키마를 먼저 확인한다.

Cloudflare Dashboard에서 생성하려면:

1. 계정 선택 → **Storage & databases → D1 SQL Database → Create Database**. 이름 `retro-flipphone-dev`로 생성한다. 이 단계도 사전 확인 후 실행한다.
2. DB 상세 페이지에서 **Database ID**를 복사한다.
3. `backend/wrangler.jsonc`의 `database_id` 자리표시자와 실제 DB 이름을 교체한다. Supabase URL·publishable key와 `ALLOWED_ORIGINS`도 배포용 값으로 설정한다. 이 값들은 공개 설정이며 비밀 키를 넣지 않는다.
4. Worker 배포 후 **Workers & Pages → retro-flipphone-api-dev → Bindings**에서 **D1 database**, 변수 이름 **DB**, 대상 DB가 맞는지 확인한다. Wrangler가 바인딩을 설정하므로 별도 중복 추가할 필요는 없다.
5. **Workers & Pages → 해당 Worker → Settings → Variables and Secrets**에서 공개 설정값이 배포되었는지 확인한다. 이 구현에서 Google Client Secret이나 Supabase 관리자 키는 Worker에도 필요하지 않다.

CLI로 신규 DB를 만들 때의 명령(확인 후에만 실행):

```powershell
cd backend
npx wrangler login
npx wrangler whoami
npx wrangler d1 create retro-flipphone-dev
```

생성 결과의 DB ID를 설정한 뒤, **별도로 원격 마이그레이션 적용 확인**을 받고 실행한다:

```powershell
npx wrangler d1 migrations list DB --remote
npx wrangler d1 migrations apply DB --remote
npx wrangler deploy
```

Worker URL을 `frontend/.env.local`의 `VITE_API_BASE_URL`에 설정한다. 로컬 UI로 원격 API를 검증한다면 Worker의 `ALLOWED_ORIGINS`에는 `http://localhost:5173`이 필요하다. 배포 UI를 추가하면 쉼표로 정확한 Origin을 나열한다. `*`은 사용하지 않는다.

공개 배포 승인 후 프론트엔드를 Cloudflare Pages에 올리는 경우, 빌드 루트는 `frontend`, 빌드 명령은 `npm run build`, 출력 디렉터리는 `dist`로 설정한다. 빌드 환경에 위 Supabase 공개 설정과 HTTPS Worker URL을 `VITE_API_BASE_URL`로 지정하고 다시 빌드한다. 공개 사이트에서는 로컬 API 주소를 사용할 수 없다. 확정된 프론트엔드 HTTPS 주소를 Supabase Site URL과 Redirect URLs, Worker의 CORS 허용 Origin에 등록한다. Google OAuth 클라이언트에는 Supabase 콜백 주소를 등록한다. [Cloudflare Pages React 배포 문서](https://developers.cloudflare.com/pages/framework-guides/deploy-a-react-site/) [Cloudflare D1 생성·바인딩 공식 문서](https://developers.cloudflare.com/d1/get-started/)

## 5. API·DB 동작

| API | 결과 |
| --- | --- |
| `GET /api/users/me` | 인증된 본인 사용자 번호·잔액 조회. 미생성 사용자는 404. |
| `POST /api/users/me/bootstrap` | 본인이 없으면 생성, 있으면 기존 정보 반환. body 필요 없음. |

모든 요청은 `Authorization: Bearer <Supabase access token>`을 사용한다. Supabase 공개키나 Google provider token을 Bearer에 넣지 않는다. Worker가 고정된 Supabase URL의 `/auth/v1/user`로 요청해 토큰을 검증한다. 이는 `auth.getUser(token)`이 사용하는 검증 경로이며, JWT를 디코딩해서 신뢰하는 방식이 아니다. 네트워크 실패 시 데이터 접근을 허용하지 않는다.

`users`: `auth_user_id` 기본키, `user_number` TEXT UNIQUE/8자리 CHECK, `credit_balance` INTEGER 기본 0/비음수 CHECK, `created_at` UTC. 선택할 번호는 서버의 암호학적 난수로 생성하고 UNIQUE 충돌은 최대 10회 재시도한다. 동일 계정의 동시 요청은 auth ID로 재조회해서 같은 번호를 반환한다. 재로그인 때 잔액을 초기화하지 않는다. 이메일·비밀번호·토큰은 D1에 저장하지 않는다.

새 인증 계정을 Supabase에서 삭제하고 다시 생성하면 UUID가 달라지므로 기존 계정의 재로그인과 다르다. 이 경우 번호를 되찾는 기능은 이번 범위에 포함하지 않는다.

## 6. 테스트 실행과 실제 E2E 확인

```powershell
cd backend
npm run typecheck
npm run lint
npm test
npm run build
```

`build`는 업로드하지 않는 dry-run이다. 테스트는 별도의 임시 D1을 사용하며 개발용 D1이나 원격 D1의 사용자 데이터를 지우지 않는다.

```powershell
cd frontend
npm run typecheck
npm run lint
npm run build
npx playwright install chromium
npm test
```

Windows에서 이미 설치한 Edge로 테스트하려면 `npx playwright install chromium` 대신 `$env:PLAYWRIGHT_CHANNEL='msedge'` 설정 후 `npm test`를 실행한다. 테스트 서버는 5175번 포트를 사용하고 테스트용 공개 설정을 별도로 주입한다. 실제 Google 계정이나 비밀 키가 필요하지 않다.

실제 설정 완료 후 확인할 E2E:

1. Google 로그인 → W-01에서 실제 8자리 번호, 0알 확인.
2. 새로고침 및 로그아웃/재로그인 → 같은 번호 유지.
3. 다른 Google 계정 → 다른 번호, 이전 계정 정보가 남지 않음.
4. API 중단 → 오류/재시도 표시. 잔액을 임의의 0이나 예시 값으로 대체하지 않음.
5. 로그아웃 → 번호·잔액 제거. 이미 발급된 access token은 만료 전까지 유효할 수 있으며 즉시 토큰 폐기를 보장하지 않는다. [Supabase 로그아웃 문서](https://supabase.com/docs/guides/auth/signout)
6. D1 행 확인. 아래 조회는 토큰·이메일을 출력하지 않는다:

```powershell
# backend에서 로컬 DB 조회
npx wrangler d1 execute DB --local --command "SELECT user_number, credit_balance, created_at FROM users;"
# 원격 설정 및 승인된 적용이 끝난 뒤에만 원격 DB 조회
npx wrangler d1 execute DB --remote --command "SELECT user_number, credit_balance, created_at FROM users;"
```

실제 Google 로그인은 계정 소유자가 브라우저에서 수행해야 한다. 테스트 결과 보고 시 로컬/테스트 대역/실제 원격 연결 여부를 구분한다.

## 7. 파일과 함수 역할

- `frontend/src/lib/supabaseClient.ts`: 공개 설정 검증과 SDK 단일 인스턴스, PKCE 자동 교환.
- `frontend/src/services/authService.ts`: 세션 복원·로그인·로그아웃·갱신·늦은 응답 차단. `useAuth`는 React에서 이 상태를 구독한다.
- `frontend/src/services/userService.ts`: 본인 조회 후 404일 때만 최초 생성 요청.
- `frontend/src/repositories/userApiRepository.ts`: Bearer 요청·타임아웃·응답 검증. 토큰을 별도 저장하지 않는다.
- `frontend/src/components/UserInfoPanel.tsx`: W-01 실제 번호·잔액과 인증 상태 표시.
- `backend/src/middleware/auth.ts`: Supabase 검증 및 Google identity 확인.
- `backend/src/services/userService.ts`: `bootstrapUser()`의 동시 생성·번호 충돌 처리.
- `backend/src/repositories/userRepository.ts`: D1 매개변수 SQL 접근.
- `backend/src/index.ts`: API 경로, CORS, 안전한 오류 응답.

## 8. 기존 기능과 범위

과제 5의 Express/Render·Supabase PostgreSQL은 사용자의 2차 승인에 따라 Workers/D1으로 변경했다. UI → Service → Repository 구조와 Google 로그인 결정은 유지한다.

폰꾸미기는 기존 브라우저 공용 초안이다. 계정별 폰 저장은 구현하지 않았으며 로그인/로그아웃 시 초안을 삭제하지 않는다. 미저장 꾸미기가 있으면 로그인 버튼을 `임시 저장 후 Google 로그인`으로 표시하고 저장 성공 후에만 이동한다. 메시지·미니게임·이미지 업로드·알 차감/선물은 구현하지 않는다.
