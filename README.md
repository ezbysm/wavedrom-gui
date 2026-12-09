# WaveDrom GUI

[WaveDrom](https://wavedrom.com/) 타이밍 다이어그램(WaveJSON)을 **마우스와 키보드로** 작성하는 편집기입니다.
미리보기는 실제 WaveDrom 엔진(v3.11.1)으로 그리므로 결과 JSON 은 WaveDrom 과 100% 호환됩니다.

## 실행

| 방법 | 설명 |
|---|---|
| **Windows 실행 파일** | `release/WaveDromGUI-v1.0.0.exe` 를 더블클릭. 설치 과정·압축 해제 없이 바로 뜨는 단일 실행 파일(약 3MB, 아이콘 포함). Windows 10/11 의 WebView2 런타임 사용(Win11 기본 내장). 설정은 `%APPDATA%` 아래 `WaveDromGUI/settings.json` 에만 저장 |
| **macOS 앱** | `release/WaveDromGUI-v1.0.0-mac.zip` 의 압축을 풀면 나오는 `WaveDromGUI.app` 을 실행 (Intel/Apple Silicon 공용). 서명·공증이 없어 처음에는 우클릭 → 열기, 또는 `xattr -cr WaveDromGUI.app` 이 필요할 수 있음 |
| **브라우저** | `release/wavedrom-gui-v1.0.0.html` 한 파일을 브라우저로 열기 (오프라인 동작) |
| 개발 실행 | `npm install && npm start` |

## 기능

- **그리기**: 파형 상태(`p n P N h l H L 0 1 x z u d = 2-9 . |`)를 팔레트에서 골라 클릭/드래그로 칠하기.
  오른쪽 빈 영역으로 드래그하면 파형이 자동 확장되고, 뒤따르는 구간과 데이터 라벨은 보존됩니다.
- **선택 + 키보드**: 셀 범위를 선택하고 문자 키로 입력, 방향키 이동, 사이클 삽입/삭제, 복사/붙여넣기.
- **신호 관리**: 추가·이름 변경·복제·삭제, 드래그로 순서 변경, 그룹(중첩)·빈 줄.
- **화살표/노드**: 지점에서 지점으로 드래그하면 노드와 화살표 생성. 20가지 모양 전부, 라벨, 숨은 노드 지원.
- **over/under 선, 세로 마커(gaps), 서브사이클(`< >`), 구간별(pw) 파형, period/phase**.
- **내보내기 설정**: PNG/JPEG/SVG, 크기(100% 이상 배율 또는 픽셀 직접 입력), 배경(자동·투명·흰색·색 지정), 여백, JPEG 품질, 미리보기, 클립보드로 이미지 복사. 설정은 저장되어 툴바의 SVG/PNG 버튼에도 적용.
- **pw 파형 그리기 창**: pw 신호를 더블클릭하면 열리는 창에서 마우스로 점을 찍어 직선·계단·곡선 구간을 그립니다. 스냅, 조절점 드래그, 숫자 입력, 프리셋(사인·삼각·톱니·펄스·RC), 실제 렌더링 미리보기, 경로 텍스트 양방향 동기화.
- **다이어그램 설정**: head/foot(text·tick·tock·every, 글자 스타일), hscale, skin 6종, hbounds, marks, arcFontSize.
- **코드 보기/편집**: 그림과 실시간 양방향 동기화, 구문 강조, 오류 표시.
- **코드 스타일**: WaveJSON(JS 리터럴) / 표준 JSON, 따옴표, 들여쓰기(2·4·탭), 배치(신호별 한 줄·펼침·최소화), 열 맞춤, 키 순서 정리.
- **저장/열기**(JSON·JSON5), **SVG/PNG 내보내기**, 실행 취소/다시 실행, 자동 임시 저장, 확대/축소.

단축키와 문법 요약은 앱의 **도움말(F1)**, WaveDrom 규칙 전체는 [docs/WAVEDROM_RULES.md](docs/WAVEDROM_RULES.md) 를 보세요.

## 개발

```bash
npm install
npm run build        # dist/ 에 렌더러 번들 + 단일 HTML 생성
npm start            # Electron 으로 실행 (개발용 셸)
npm test             # 단위 테스트 + 브라우저 E2E 테스트
xvfb-run -a node test/e2e/electron.mjs   # Electron 셸 테스트 (Linux)
npm run dist:win     # Windows 단일 exe 빌드 (Neutralinojs, 리소스 내장) → release/WaveDromGUI-v1.0.0.exe
npm run dist:mac     # macOS 앱 번들 빌드 → release/WaveDromGUI-v1.0.0-mac.zip (Linux/macOS 에서 실행, zip 필요)
WDG_NEU=mac xvfb-run -a node test/e2e/neutralino.mjs   # macOS 번들과 같은 배치를 Linux 바이너리로 자체 테스트
xvfb-run -a node test/e2e/neutralino.mjs # 같은 내장 빌드의 Linux 바이너리로 열기/저장/설정 자체 테스트
npm run dist:win-electron   # (선택) 예전 Electron 포터블 exe → release-build/
WDG_APP=$PWD/release-build/win-unpacked/resources/app.asar xvfb-run -a node test/e2e/electron.mjs   # 패키징된 앱 검증
```

구조:

```
src/js/model.js      WaveJSON 모델과 편집 연산 (DOM 비의존, 단위 테스트 대상)
src/js/stringify.js  코드 스타일별 코드 생성기 + 구문 강조
src/js/app.js        UI (캔버스 오버레이, 속성 패널, 코드 패널, 파일 입출력)
electron/            개발용 데스크톱 셸 (메뉴, 파일 대화상자)
neutralino/          배포용 단일 exe 설정과 아이콘 (icon.svg / icon.png)
test/unit, test/e2e  테스트
release/             배포용 빌드 결과물
```

## 테스트 범위

- 단위: 모든 코드 스타일(144가지 조합) × 예제 코퍼스에 대해 생성 코드를 다시 파싱해 WaveDrom 렌더 결과(SVG)가 원본과 동일한지 확인,
  브릭 레이아웃이 WaveDrom 과 일치하는지, 칠하기/삽입/삭제 시 데이터·노드 정렬 유지 등.
- E2E: 실제 마우스·키보드 이벤트로 모든 도구와 패널, 저장/열기/내보내기를 검증 (Chromium).
- Electron: 파일 인자 열기, 저장, 내보내기, 닫기 확인.

- Neutralino: 리소스 내장 바이너리에서 렌더링, 파일 인자 열기, 저장, 바이너리 쓰기, 설정 저장, 실행 파일 옆에 부가 파일을 만들지 않음.

Windows 실행 파일은 Linux 에서 교차 빌드한 것으로, 같은 내장 빌드의 Linux 바이너리로 테스트했습니다 (Windows 에서 직접 실행해 검증하지는 않았습니다). macOS 앱도 같은 방식으로 Linux 에서 만들었고 macOS 에서 직접 실행해 보지는 않았습니다. 코드 서명이 없어 처음 실행 시 SmartScreen 경고가 나올 수 있습니다.
