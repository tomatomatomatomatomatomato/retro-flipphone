# 레트로 폴더폰 꾸미기 — 프론트엔드

기존 React + TypeScript + Vite 프로젝트에 폴더폰 꾸미기와 사용자 관리 E2E 코드를 구현했습니다. 실제 Google 로그인은 외부 서비스 설정 후 사용할 수 있습니다.

## 실행

```powershell
cd frontend
npm install
npm run dev
```

## 검증

```powershell
npm run typecheck
npm run lint
npm run build
# 최초 1회: npx playwright install chromium
npm test
```

## 현재 기능

홈(W-01) / 폰꾸미기(W-02), 디자인 3종, 4방향 전환, 색상·배경·스티커 선택, 스티커 드래그·키보드 이동·회전·삭제, 확대·축소, localStorage 임시 저장과 복원을 제공합니다.

스티커를 선택하고 방향키로 이동하거나 Delete/Backspace로 삭제할 수 있습니다. 임시 저장하면 홈으로 돌아가며 새로고침 후 복원됩니다. 저장 전 변경 내용은 새로고침 시 사라집니다.

UI → Service → Repository 구조를 사용합니다. Google/Supabase 인증과 Workers/D1 사용자 API를 연결하고 홈에 사용자 번호·보유 알을 표시합니다. `.env.example`을 `.env.local`로 복사하고 실제 공개 설정값을 입력해야 로그인 버튼이 활성화됩니다. 설정 전에도 꾸미기는 사용 가능합니다.

폰과 배경은 임시 CSS, 스티커는 기호·이모지입니다. 폰 데이터는 계속 브라우저 공용 초안이며 사용자별 서버 저장, 메시지, 알 사용·선물, 미니게임은 미구현입니다.

파일별 역할, 문서 간 차이와 테스트 절차는 [1단계 구현 기록](../docs/IMPLEMENTATION_STEP1.md)을 참고하세요.

**Google Cloud / Supabase / Cloudflare 설정, 로컬 실행 및 원격 검증 절차:** [사용자 관리 E2E 안내](../docs/USER_MANAGEMENT_E2E.md).
