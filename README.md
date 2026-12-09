# WaveDrom GUI

[WaveDrom](https://wavedrom.com/) 타이밍 다이어그램(WaveJSON)을 **마우스와 키보드로** 작성하는 편집기입니다.
미리보기는 실제 WaveDrom 엔진(v3.11.1)으로 그리므로 결과 JSON 은 WaveDrom 과 100% 호환됩니다.

## 실행

| 방법 | 설명 |
|---|---|
| **Windows 실행 파일** | `release/WaveDromGUI-1.0.0-win-x64-portable.exe` 를 더블클릭 (설치 불필요) |
| **브라우저** | `release/wavedrom-gui.html` 한 파일을 브라우저로 열기 (오프라인 동작) |
| 개발 실행 | `npm install && npm start` |

## 기능

- **그리기**: 파형 상태(`p n P N h l H L 0 1 x z u d = 2-9 . |`)를 팔레트에서 골라 클릭/드래그로 칠하기.
  오른쪽 빈 영역으로 드래그하면 파형이 자동 확장되고, 뒤따르는 구간과 데이터 라벨은 보존됩니다.
- **선택 + 키보드**: 셀 범위를 선택하고 문자 키로 입력, 방향키 이동, 사이클 삽입/삭제, 복사/붙여넣기.
- **신호 관리**: 추가·이름 변경·복제·삭제, 드래그로 순서 변경, 그룹(중첩)·빈 줄.
- **화살표/노드**: 지점에서 지점으로 드래그하면 노드와 화살표 생성. 20가지 모양 전부, 라벨, 숨은 노드 지원.
- **over/under 선, 세로 마커(gaps), 서브사이클(`< >`), 구간별(pw) 파형, period/phase**.
- **다이어그램 설정**: head/foot(text·tick·tock·every, 글자 스타일), hscale, skin 6종, hbounds, marks, arcFontSize.
- **코드 보기/편집**: 그림과 실시간 양방향 동기화, 구문 강조, 오류 표시.
- **코드 스타일**: WaveJSON(JS 리터럴) / 표준 JSON, 따옴표, 들여쓰기(2·4·탭), 배치(신호별 한 줄·펼침·최소화), 열 맞춤, 키 순서 정리.
- **저장/열기**(JSON·JSON5), **SVG/PNG 내보내기**, 실행 취소/다시 실행, 자동 임시 저장, 확대/축소.

단축키와 문법 요약은 앱의 **도움말(F1)**, WaveDrom 규칙 전체는 [docs/WAVEDROM_RULES.md](docs/WAVEDROM_RULES.md) 를 보세요.

## 개발

```bash
npm install
npm run build        # dist/ 에 렌더러 번들 + 단일 HTML 생성
npm start            # Electron 으로 실행
npm test             # 단위 테스트 + 브라우저 E2E 테스트
xvfb-run -a node test/e2e/electron.mjs   # Electron 셸 테스트 (Linux)
npm run dist:win     # Windows 포터블 exe 빌드 → release-build/ (결과물을 release/ 로 복사)
WDG_APP=$PWD/release-build/win-unpacked/resources/app.asar xvfb-run -a node test/e2e/electron.mjs   # 패키징된 앱 검증
```

구조:

```
src/js/model.js      WaveJSON 모델과 편집 연산 (DOM 비의존, 단위 테스트 대상)
src/js/stringify.js  코드 스타일별 코드 생성기 + 구문 강조
src/js/app.js        UI (캔버스 오버레이, 속성 패널, 코드 패널, 파일 입출력)
electron/            데스크톱 셸 (메뉴, 파일 대화상자)
test/unit, test/e2e  테스트
release/             배포용 빌드 결과물
```

## 테스트 범위

- 단위: 모든 코드 스타일(144가지 조합) × 예제 코퍼스에 대해 생성 코드를 다시 파싱해 WaveDrom 렌더 결과(SVG)가 원본과 동일한지 확인,
  브릭 레이아웃이 WaveDrom 과 일치하는지, 칠하기/삽입/삭제 시 데이터·노드 정렬 유지 등.
- E2E: 실제 마우스·키보드 이벤트로 모든 도구와 패널, 저장/열기/내보내기를 검증 (Chromium).
- Electron: 파일 인자 열기, 저장, 내보내기, 닫기 확인.

Windows 실행 파일은 Linux 에서 교차 빌드한 것으로, 같은 코드를 Linux Electron 에서 테스트했습니다.
