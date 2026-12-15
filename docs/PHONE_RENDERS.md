# 휴대폰 고정 렌더 제작과 확인

## 브라우저 비교

저장소 루트에서 `npm.cmd --prefix frontend run dev`를 실행하고 Vite가 출력한 주소를 연다. 폰꾸미기에서 기종을 선택한다. 같은 주소 뒤에 `?housing=css`를 붙이면 개발 모드에서 기존 외형을 볼 수 있다. 저장 형식은 양쪽 모두 같다. 같은 임시 저장 상태로 비교하려면 먼저 저장하고 각 탭에서 새로고침한다.

| 기종 | 기존 | Blender와 React 합성 |
| --- | --- | --- |
| 메탈 폴더 | [CSS](metal-css.png) | [네 방향](metal-render.png) |
| 초콜릿 폴더 | [CSS](gloss-css.png) | [네 방향](gloss-render.png) |
| 슬라이드폰 | [CSS](slider-css.png) | [네 방향](slider-render.png) |
| 안테나 폴더 | [CSS](antenna-css.png) | [네 방향](antenna-render.png) |

## 다시 제작하기

웹 실행에는 아래 도구가 필요 없다. 자산을 재생성할 때만 Windows x64와 Python 3.11에서 저장소 루트 기준으로 실행한다. 처음 한 번만 설치한다.

```powershell
py -3.11 -m pip install --no-user --target .tmp-tools/blender bpy==4.3.0 numpy==1.26.4 pillow==13.0.0
```

```powershell
py -3.11 tools/render_phone.py metal
py -3.11 tools/render_phone.py gloss
py -3.11 tools/render_phone.py slider
py -3.11 tools/render_phone.py antenna
```

각 명령은 해당 기종의 공개 WebP 32개와 `frontend/src/components/<기종>.json`을 갱신한다. Blender 장면은 Python 프로세스 안에서 생성한다. 별도 .blend 파일이나 수동 편집이 필요 없다. 모델 모양과 조명은 `tools/render_phone.py`에서 수정한다. 다른 Blender 작업을 열어 둔 콘솔에 붙여넣지 않는다. 스크립트가 빈 장면으로 초기화한다.

메탈과 초콜릿의 형상, 헤어라인, 유광 코팅, 반사판은 `tools/fold_models.py`에서 조정한다. 공통 카메라와 색상 출력은 `tools/render_phone.py`에서 관리한다. JSON의 clockY는 뒷면 시계의 중심 높이다.

형상이나 카메라를 바꾸면 해당 기종의 스티커 마스크도 재생성한다. 다음 명령은 기존 컬러 이미지와 좌표 파일을 유지하고 네 기종의 부착 마스크만 갱신한다.

```powershell
foreach ($model in 'metal','gloss','slider','antenna') {
  py -3.11 tools/render_phone.py $model --stickers
}
```

## 좌표와 마스크

- 모델마다 한 장면을 사용한다. 정면과 후면은 수평, 좌우는 회전각 ±54도와 고도 8도의 직교 카메라다. 좌우 표기는 기존 스티커 저장 관례를 따른다. 왼쪽 보기에서 화면 오른쪽 가장자리가 left-side다.
- 원점은 460 높이의 중앙이며 +Z가 화면 앞쪽이다. JSON의 panels는 위쪽부터 [시작 Y, 끝 Y, 전면 Z, 두께]이고 screen은 [폭, 높이, 중심 Y, 유리 Z]다. 길이 단위 하나는 확대 전 CSS 1px이다. 자산은 440×1060으로 만들어 220×530에 배치한다.
- Cycles로 조명과 재질을 렌더한 후 동일 카메라에서 발광 재질로 부품 구분용 이미지를 만든다. 빨강은 상부, 초록은 하부다. 파랑은 슬라이드와 안테나의 기타 도색 부품이며 메탈과 초콜릿에서는 도색을 제외할 스티커 표면이다. 방향별 silver, blue, pink, cream, mint, purple WebP와 상하부용 0, 1 알파 마스크를 출력한다. 초콜릿의 silver는 기존 블랙과 은색 테두리 조합이고 나머지 색은 검은 바탕과 섞여 칩보다 어둡다. 칩 변경 시 스크립트의 팔레트도 갱신한다.
- React의 renderProjection은 기존 surface, x, y에서 스티커 중심을 복원한다. 앞면과 측면을 펼친 좌표에서 한 스티커를 나누고 5단위 모서리의 1/4 원을 네 구간으로 근사한다. 렌더와 같은 직교 변환 및 패널 마스크로 표시한다. 시계와 사용자 배경도 유리 평면의 변환을 공유한다. 조작 핸들은 저장 데이터에 들어가지 않는다.
- `sticker-<방향>-0.webp`와 `sticker-<방향>-1.webp`는 유리, 테두리, 키패드, 버튼까지 포함하는 상하부 가시 영역이다. 힌지, 안테나, 레일은 깊이 검사에 참여하지만 부착 영역에서 제외한다. 패널 선택은 스티커 중심 기준이며 두 부품에 걸친 스티커는 한쪽에서 잘린다. 힌지 틈의 좌표는 저장값을 유지하고 표시할 때 가까운 패널로 보정한다. 버튼별 높이와 끝의 복합 곡면은 패널 투영으로 근사한다.
- 크기 범위는 50~400%다. 프론트엔드와 Worker가 같은 범위 검증을 사용하므로 기존 150%를 초과하는 꾸미기를 계정에 저장하려면 Worker도 함께 업데이트한다. 게임 중에는 게임 화면을 스티커보다 위에 표시한다.
- 새 기종은 제작 스크립트에 지오메트리와 패널 정보를 정의하고 renderProjection에 생성된 JSON을 등록한다. 현재 투영은 상하 두 부품 기준이다. 카메라 프레임이나 베벨 반경을 바꾸면 renderHousing.css, StickerArtwork.tsx와 renderProjection.ts의 대응 값도 조정한다.

## 로컬 검증

프론트엔드에서 Chrome 사용 시 PowerShell에 `$env:PLAYWRIGHT_CHANNEL='chrome'`을 설정하고 `npm.cmd test`를 실행한다. 인증과 계정 저장은 테스트 응답을 사용한다. 운영 Google 로그인과 D1, R2 쓰기 여부는 이 테스트로 확인할 수 없다.

수동으로는 각 기종에서 왼쪽 또는 오른쪽을 열고 별을 붙여 확대, 회전 후 앞면으로 전환한다. 하나의 항목이 가장자리에서 이어지는지 확인한다. 뒷면에서 붙인 스티커는 정면에 나타나지 않아야 한다. 배경을 바꾸고 네 방향을 확인한 뒤 임시 저장과 새로고침을 확인한다.
