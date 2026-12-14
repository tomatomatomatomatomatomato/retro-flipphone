# 폴더폰 모델과 개인 이미지

## 모델과 저장 형식

모델 설정은 `frontend/src/domain/phoneModels.ts`에서 관리합니다. 기존 클래식·스퀘어·슬림에 메탈 폴더와 초콜릿 폴더를 추가했습니다. 메탈 폴더는 Motorola V3의 얇은 플립, 평평한 키패드, 하단 턱을 참고했습니다. 초콜릿 폴더는 LG KG810의 검은 광택, 외부 LCD, 터치 키 배치를 참고했습니다. 제조사 표장은 화면에 표시하지 않습니다. [Motorola V3 서비스 매뉴얼](https://firmware.center/firmware/Motorola/RAZR%20V3%20%28Razor%29/Service%20Docs/SM_V3_A4_C_L12_V1.pdf#page=13) · [LG KG810 사용자 매뉴얼](https://gscs-b2c.lge.com/downloadFile?fileId=KROWM000117537.pdf#page=13)

`phone_decorations`의 현재 모델 필드와 `revision`은 계속 사용합니다. `otherModels`는 모델을 전환할 때 이전 모델의 색·배경·스티커 좌표를 보관합니다. `customWallpaper`는 이미지 ID, 맞춤 방식, 확대, 가로·세로 위치를 저장합니다. 업로드 스티커는 기존 `catalogId`에 `upload:<이미지 ID>`를 넣으므로 표면, 위치, 회전, 크기와 Edge Wrapping 계산을 함께 재사용합니다. 기존 필드만 가진 저장본과 브라우저 초안도 읽을 수 있습니다.

## 이미지 저장과 권한

- PNG, JPEG, WebP 정지 이미지를 지원합니다. 파일당 2 MiB, 가로·세로 각각 2048px, 계정당 24개와 20 MiB까지 허용합니다. 스티커와 배경화면은 같은 이미지 목록을 사용합니다.
- `PHONE_IMAGES` R2 바인딩이 파일을 저장하고, D1의 `phone_images`가 사용자 ID, 이미지 ID, MIME, 크기와 저장 상태를 관리합니다.
- 목록·업로드·다운로드·삭제에는 기존 Supabase 액세스 토큰이 필요합니다. Worker는 인증된 계정의 파일만 조회하며 다운로드에 `Cache-Control: no-store`를 적용합니다. 브라우저는 인증 요청으로 받은 파일에 임시 Blob URL을 할당합니다.
- 저장된 모델에서 사용 중인 파일은 그 모델에서 스티커를 제거하거나 배경을 변경하고 **계정에 저장**한 뒤 삭제할 수 있습니다.

## 로컬 검증

1. `backend/`에서 `npm run db:migrate:local`을 실행합니다. `npm run dev -- --local`로 로컬 D1과 R2를 사용합니다. 개발용 Supabase 및 CORS 설정은 [백엔드 README](../backend/README.md)를 따릅니다.
2. `frontend/`의 API 주소를 로컬 Worker로 설정합니다. Google 로그인 후 투명 PNG를 선택하고 미리보기를 확인한 뒤 업로드합니다.
3. 왼쪽이나 오른쪽에서 개인 스티커를 배치해 앞면에 이어지는지 확인합니다. 같은 이미지를 배경화면으로 적용해 맞춤, 확대, 위치를 조절합니다. 모델을 바꿨다가 돌아와 설정이 유지되는지 확인하고 계정에 저장합니다.
4. 새 Chrome 프로필이나 시크릿 창에서 같은 Google 계정으로 로그인해 같은 이미지와 모델이 보이는지 확인합니다. 별도 계정에서는 각자의 이미지 목록과 꾸미기만 보여야 합니다.
5. `backend/`에서 `npm test`, `frontend/`에서 `npm test`를 실행합니다. 백엔드 테스트는 로컬 D1/R2와 인증 응답을 사용하며, 브라우저 테스트는 계정별 API 응답을 재현합니다.

## 운영 연결 순서

1. Cloudflare에서 비공개 R2 버킷을 생성합니다. `backend/wrangler.jsonc`의 `PHONE_IMAGES` 바인딩에 설정된 이름은 `retro-flipphone-private-images`입니다. 다른 이름을 사용하면 `bucket_name`을 맞춥니다. 공개 URL을 켤 필요는 없습니다. [Cloudflare R2 Workers 바인딩](https://developers.cloudflare.com/r2/api/workers/workers-api-usage/)
2. 대상 운영 D1을 확인하고 승인 후 `backend/`에서 `npx wrangler d1 migrations apply DB --remote`로 대기 중인 마이그레이션을 적용합니다.
3. 승인된 배포 절차에 따라 Workers, Pages 순서로 배포한 뒤 실제 Google 계정 두 개로 검증합니다. 업로드는 기존 Supabase 토큰을 재사용하므로 별도 OAuth 제공자나 R2 공개 키가 필요하지 않습니다.
