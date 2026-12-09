export const helpHTML = `
<div class="help">
<h2>WaveDrom GUI 도움말</h2>
<div class="cols">
<div>
<h3>마우스</h3>
<table>
<tr><th>선택 도구 (V)</th><td>셀 클릭/드래그 = 범위 선택 · Shift+클릭 = 범위 확장<br>더블클릭 = 0↔1 전환, 데이터 라벨 편집<br>우클릭 = 상태/삽입/삭제 메뉴</td></tr>
<tr><th>그리기 도구 (B)</th><td>왼쪽 팔레트에서 상태를 고르고 클릭/드래그로 칠하기.<br>회색 빈 영역까지 드래그하면 파형이 자동으로 늘어남.<br>여러 신호에 걸쳐 드래그하면 한꺼번에 칠함</td></tr>
<tr><th>화살표·노드 (E)</th><td>지점 → 지점 드래그 = 화살표(노드 자동 생성)<br>지점 클릭 = 노드 추가/선택 · 화살표 클릭 = 선택</td></tr>
<tr><th>위/아래 선 (O)</th><td>신호 위쪽 절반 드래그 = over, 아래쪽 = under</td></tr>
<tr><th>세로 마커 (G)</th><td>사이클 열 클릭 = 전체 높이 마커(gaps) 놓기/지우기</td></tr>
<tr><th>신호 이름</th><td>클릭 = 선택 (Ctrl/Shift 로 여러 개)<br>더블클릭 = 이름 바꾸기 · 위아래 드래그 = 순서/그룹 이동</td></tr>
<tr><th>그룹 괄호</th><td>클릭 = 그룹 선택 · 더블클릭 = 그룹 이름</td></tr>
<tr><th>내보내기</th><td>툴바의 <b>SVG</b> / <b>PNG</b> = 바로 내보내기 · <b>내보내기…</b>(Ctrl+Shift+E) = 형식(PNG/JPEG/SVG), 크기(100% 이상 배율 또는 픽셀), 배경(자동/투명/흰색/색 지정), 여백, JPEG 품질 설정과 클립보드 복사<br>설정은 저장되어 SVG / PNG 버튼에도 적용됩니다.</td></tr>
<tr><th>pw 파형 그리기</th><td>신호 속성의 <b>구간별(pw) 파형으로 전환</b> 뒤 파형을 더블클릭(또는 <b>✎ pw 그리기…</b>)하면 그리기 창이 열립니다.<br>펜(P): 클릭마다 점 추가, Enter/Esc/더블클릭 = 선 끝내기 · 구간 모양: 직선(1) 계단(2) 곡선(3)<br>선택·이동(V): 점·조절점·구간 드래그, 선 위 더블클릭 = 점 끼워넣기, 우클릭 = 모양 변경/삭제 · 지우개(E)<br>Shift = 수평/수직 고정 · Alt = 스냅 끄기 · 방향키 = 한 칸 이동 · Ctrl+Z/Y · Ctrl+Enter = 적용</td></tr>
<tr><th>Ctrl+휠</th><td>확대/축소</td></tr>
</table>
<h3>키보드</h3>
<table>
<tr><th>p n P N h l H L 0 1 x z u d = 2-9 . |</th><td>선택한 셀에 상태 입력 (한 칸 선택 시 다음 칸으로 이동).<br>선택이 없으면 그리기 붓으로 지정</td></tr>
<tr><th>방향키 / Shift+방향키</th><td>셀 이동 / 범위 확장</td></tr>
<tr><th>Enter · F2</th><td>데이터 라벨 / 신호 이름 편집 (Tab = 다음 라벨)</td></tr>
<tr><th>Insert · Shift+Insert</th><td>사이클 삽입 (선택 신호 · 모든 신호)</td></tr>
<tr><th>Delete · Shift+Delete</th><td>사이클/신호/화살표/노드 삭제 (모든 신호에서 사이클 삭제)</td></tr>
<tr><th>Alt+↑/↓</th><td>신호 위/아래로 이동</td></tr>
<tr><th>Ctrl+C / X / V / D</th><td>복사 / 잘라내기 / 붙여넣기 / 복제</td></tr>
<tr><th>Ctrl+G · Ctrl+Shift+G</th><td>그룹으로 묶기 · 그룹 해제</td></tr>
<tr><th>Ctrl+Z · Ctrl+Y</th><td>실행 취소 · 다시 실행</td></tr>
<tr><th>Ctrl+N / O / S / Shift+S</th><td>새 파일 / 열기 / 저장 / 다른 이름으로</td></tr>
<tr><th>Ctrl + / − / 0</th><td>확대 / 축소 / 화면 맞춤</td></tr>
<tr><th>Esc</th><td>선택 해제 → 선택 도구로</td></tr>
</table>
</div>
<div>
<h3>WaveJSON 문법 요약</h3>
<table>
<tr><th>signal</th><td>신호 배열. 항목은 <code>{name, wave, data, node, period, phase, over, under}</code>, 빈 줄 <code>{}</code>, 또는 그룹 <code>['이름', …]</code> (중첩 가능)</td></tr>
<tr><th>wave</th><td>한 글자 = 한 사이클.<br><code>p n</code> 클록, <code>P N</code> 에지 화살표 클록<br><code>0 1</code> 레벨, <code>h l</code> 에지 있는 레벨, <code>H L</code> 화살표 에지<br><code>x</code> 불정, <code>z</code> Hi-Z, <code>u d</code> 풀업/풀다운<br><code>=</code> <code>2</code>–<code>9</code> 데이터(색상별)<br><code>.</code> 이전 상태 유지, <code>|</code> 유지 + gap 표시<br><code>&lt; … &gt;</code> 서브사이클(반 사이클 단위)</td></tr>
<tr><th>data</th><td>데이터 구간의 라벨. 배열 <code>['a','b']</code> 또는 공백 구분 문자열 <code>'a b'</code></td></tr>
<tr><th>node</th><td>사이클 경계에 붙는 이름표. <code>'.a..b'</code> — 소문자는 표시, 대문자는 숨김</td></tr>
<tr><th>period / phase</th><td>문자당 길이 배수 / 왼쪽 이동량(사이클, 음수=오른쪽)</td></tr>
<tr><th>over / under</th><td>파형 위/아래 굵은 선. <code>1</code>–<code>8</code> 색 시작, <code>.</code> 계속, <code>0</code> 끝</td></tr>
<tr><th>edge</th><td><code>'a~&gt;b 라벨'</code> — 노드 a 에서 b 로.<br>모양: <code>- ~ -~ ~- -| |- -|-</code> 와 화살촉 <code>-&gt; ~&gt; -~&gt; ~-&gt; -|&gt; |-&gt; -|-&gt; &lt;-&gt; &lt;~&gt; &lt;-~&gt; &lt;-|&gt; &lt;-|-&gt;</code>, 치수선 <code>+</code></td></tr>
<tr><th>gaps</th><td>모든 신호에 걸친 세로 마커. 사이클마다 공백 구분: <code>. 0 1 2 3 [ ] ( ) )( (( )) s</code></td></tr>
<tr><th>head / foot</th><td><code>{text, tick, tock, every}</code> — 제목과 눈금 번호</td></tr>
<tr><th>config</th><td><code>{hscale, skin, hbounds:[a,b], marks, arcFontSize}</code><br>skin: default, narrow, narrower, narrowerer, lowkey, dark</td></tr>
<tr><th>텍스트 서식</th><td>이름·라벨에 <code>&lt;b&gt; &lt;i&gt; &lt;o&gt; &lt;ins&gt; &lt;s&gt; &lt;sub&gt; &lt;sup&gt; &lt;tt&gt;</code> 사용 가능.<br><code>['tspan', {class:'h3 error'}, '글자']</code> 형태(JsonML)도 입력 가능</td></tr>
</table>
<h3>코드 패널</h3>
<p>아래쪽 코드는 그림과 실시간으로 동기화됩니다. 직접 고치면 그림에 바로 반영되고, 형식·따옴표·들여쓰기·배치 스타일을 바꿀 수 있습니다. 저장 파일은 코드 패널에 보이는 그대로 기록됩니다.</p>
</div>
</div>
</div>`;
