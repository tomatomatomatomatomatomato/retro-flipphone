# GitHub Actions와 Cloudflare 배포

## 실행 흐름

| 워크플로 | 실행 조건 | 작업 |
| --- | --- | --- |
| CI | 모든 브랜치 push 및 Pull Request, 배포 워크플로 호출 | Node.js 24, 각 lockfile로 `npm ci`, 프론트와 백엔드에서 각각 타입 검사·린트·테스트·빌드 |
| Deploy to Cloudflare | `main`에서 수동 실행 | 선택한 대상 하나를 배포. 같은 커밋의 CI 두 작업이 모두 통과해야 진행 |

프론트 테스트는 Playwright Chromium과 HTTP 테스트 대역을 사용한다. 백엔드 테스트는 Miniflare의 로컬 D1과 인증 응답 테스트 대역을 사용한다. 백엔드 CI 빌드는 Wrangler dry-run이다. CI에 Cloudflare 또는 Supabase 자격 증명을 전달하지 않는다.

Pages 작업은 세 가지 공개 Vite 변수로 빌드한 `frontend/dist`를 기존 `retro-flipphone` 프로젝트의 운영 브랜치로 Direct Upload한다. Worker 작업은 기존 `retro-flipphone-api-dev`에 배포한다. 지정된 D1 UUID는 배포 러너의 Wrangler 설정에만 반영한다. 두 작업 모두 저장소의 backend lockfile에 고정된 Wrangler를 사용한다. 워크플로에는 원격 D1 생성 및 마이그레이션 명령이 없다.

## 최초 설정 순서

1. 먼저 `git -c core.quotePath=false ls-files --cached --others --exclude-standard`로 업로드 후보를 확인한다. 변경 내용을 스테이징한 뒤 `git diff --cached --name-only`와 `git diff --cached`로 실제 첫 커밋을 검토한다. `.env.local`, `.dev.vars`, 비밀 키와 토큰은 로컬에 보관한다.
2. GitHub에서 README나 라이선스 초기 커밋 없이 빈 저장소를 만든다. 첫 커밋을 만들고 로컬 브랜치를 `git branch -M main`으로 정리한 다음 `git remote add origin <GitHub 저장소 URL>`을 실행한다.
3. Cloudflare 대시보드에서 기존 Pages 프로젝트의 **Production branch**, 기존 Worker의 HTTPS URL, 기존 Worker에서 사용 중인 D1의 UUID를 확인한다. Worker의 `DB` 바인딩과 DB의 스키마 상태를 확인한다. 원격 DB 또는 스키마 작업이 필요하면 별도로 승인받아 진행한다.
4. GitHub 저장소의 **Settings → Secrets and variables → Actions → Secrets**에 아래 두 값을 등록한다. Cloudflare API 토큰은 대상 계정으로 범위를 제한하고 **Cloudflare Pages Edit**와 **Workers Scripts Edit** 권한을 부여한다. [Cloudflare Pages Direct Upload 문서](https://developers.cloudflare.com/pages/how-to/use-direct-upload-with-continuous-integration/) [Wrangler 배포 인증 문서](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/)
5. 같은 화면의 **Variables** 탭에 아래 공개 설정을 등록한다. Vite 공개 설정은 최종 브라우저 번들에 포함되므로 Supabase publishable key만 사용한다.
6. 업로드 검토를 마치고 `git push -u origin main`을 실행한다. GitHub 저장소 기본 브랜치가 `main`인지 확인하고 첫 CI의 두 검사 결과를 확인한다. [GitHub 수동 워크플로 문서](https://docs.github.com/en/actions/managing-workflow-runs/manually-running-a-workflow)
7. 배포를 승인한 뒤 **Actions → Deploy to Cloudflare → Run workflow**에서 `main`과 대상을 선택한다. 두 구성 요소를 배포할 경우 `worker` 실행이 끝난 뒤 `pages`를 실행한다. 기존 공개 주소 `https://retro-flipphone.pages.dev/`에서 폰꾸미기와 Google 로그인·사용자 조회를 확인한다. 인증 확인에는 실제 Google OAuth 설정, Worker CORS 허용 출처, 기존 D1 스키마가 필요하다.

| 등록 위치 | 이름 | 값 |
| --- | --- | --- |
| Secret | `CLOUDFLARE_API_TOKEN` | 위 권한을 부여한 계정 범위 토큰 |
| Secret | `CLOUDFLARE_ACCOUNT_ID` | 두 배포 대상이 속한 Cloudflare 계정 ID |
| Variable | `PAGES_PRODUCTION_BRANCH` | 기존 Pages 프로젝트의 운영 브랜치 이름. GitHub의 `main`과 독립적인 값 |
| Variable | `WORKER_D1_DATABASE_ID` | 기존 Worker의 `DB`가 가리켜야 하는 D1 데이터베이스 UUID |
| Variable | `VITE_SUPABASE_URL` | Supabase 프로젝트의 HTTPS URL |
| Variable | `VITE_SUPABASE_PUBLISHABLE_KEY` | 해당 프로젝트의 `sb_publishable_…` 공개 키 |
| Variable | `VITE_API_BASE_URL` | 기존 Worker의 HTTPS 원본 주소. 경로 제외 |

추후 자동 배포를 승인하면 `deploy.yml`에 `push.branches: [main]` 이벤트를 추가하고, 각 배포 작업의 `if`에 `push`일 때 자동 실행할 대상을 명시한다. 같은 커밋의 공통 CI를 호출하는 `needs: checks`는 유지한다. 두 대상을 항상 순서대로 배포하려면 자동 실행 경로에서 Pages가 Worker 성공도 기다리도록 구성한다.
