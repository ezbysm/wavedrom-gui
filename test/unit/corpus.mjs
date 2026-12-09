// WaveDrom 튜토리얼/기능 전체를 덮는 예제 모음 (호환성 테스트용)
export const corpus = [
  { signal: [{ name: 'Alfa', wave: '01.zx=ud.23.456789' }] },
  { signal: [
    { name: 'pclk', wave: 'p.......' }, { name: 'Pclk', wave: 'P.......' },
    { name: 'nclk', wave: 'n.......' }, { name: 'Nclk', wave: 'N.......' }, {},
    { name: 'clk0', wave: 'phnlPHNL' }, { name: 'clk1', wave: 'xhlhLHl.' }, { name: 'clk2', wave: 'hpHplnLn' },
    { name: 'clk3', wave: 'nhNhplPl' }, { name: 'clk4', wave: 'xlh.L.Hx' }] },
  { signal: [
    { name: 'clk', wave: 'P......' },
    { name: 'bus', wave: 'x.==.=x', data: ['head', 'body', 'tail', 'data'] },
    { name: 'wire', wave: '0.1..0.' }] },
  { signal: [
    { name: 'clk', wave: 'p.....|...' },
    { name: 'Data', wave: 'x.345x|=.x', data: ['head', 'body', 'tail', 'data'] },
    { name: 'Request', wave: '0.1..0|1.0' }, {},
    { name: 'Acknowledge', wave: '1.....|01.' }] },
  { signal: [
    { name: 'clk', wave: 'p..Pp..P' },
    ['Master', ['ctrl', { name: 'write', wave: '01.0....' }, { name: 'read', wave: '0...1..0' }],
      { name: 'addr', wave: 'x3.x4..x', data: 'A1 A2' }, { name: 'wdata', wave: 'x3.x....', data: 'D1' }],
    {},
    ['Slave', ['ctrl', { name: 'ack', wave: 'x01x0.1x' }], { name: 'rdata', wave: 'x.....4x', data: 'Q2' }]] },
  { signal: [
    { name: 'CK', wave: 'P.......', period: 2 },
    { name: 'CMD', wave: 'x.3x=x4x=x=x=x=x', data: 'RAS NOP CAS NOP NOP NOP NOP', phase: 0.5 },
    { name: 'ADDR', wave: 'x.=x..=x........', data: 'ROW COL', phase: 0.5 },
    { name: 'DQS', wave: 'z.......0.1010z.' },
    { name: 'DQ', wave: 'z.........5555z.', data: 'D0 D1 D2 D3' }] },
  { signal: [
    { name: 'clk', wave: 'p....' },
    { name: 'Data', wave: 'x345x', data: 'a b c' },
    { name: 'Request', wave: '01..0' }],
    head: { text: 'WaveDrom example', tick: 0, every: 2 },
    foot: { text: 'Figure 100', tock: 9 } },
  { signal: [
    { name: 'clk', wave: 'p.....PPPPp....' },
    { name: 'dat', wave: 'x....2345x.....', data: 'a b c d' },
    { name: 'req', wave: '0....1...0.....' }],
    head: { text: ['tspan', ['tspan', { class: 'error h1' }, 'error '], ['tspan', { class: 'warning h2' }, 'warning '],
      ['tspan', { class: 'info h3' }, 'info '], ['tspan', { class: 'success h4' }, 'success '],
      ['tspan', { class: 'muted h5' }, 'muted '], ['tspan', { class: 'h6' }, 'h6 '], 'default ',
      ['tspan', { fill: 'pink', 'font-weight': 'bold', 'font-style': 'italic' }, 'pink-bold-italic']] },
    foot: { text: ['tspan', 'E=mc', ['tspan', { dy: '-5' }, '2'], ['tspan', { dy: '5' }, '. '], ['tspan', { 'font-size': '25' }, 'B '],
      ['tspan', { 'text-decoration': 'overline' }, 'over '], ['tspan', { 'text-decoration': 'underline' }, 'under '],
      ['tspan', { 'baseline-shift': 'sub' }, 'sub '], ['tspan', { 'baseline-shift': 'super' }, 'super ']], tock: -5 } },
  { signal: [
    { name: 'A', wave: '01........0....', node: '.a........j' },
    { name: 'B', wave: '0.1.......0.1..', node: '..b.......i' },
    { name: 'C', wave: '0..1....0...1..', node: '...c....h..' },
    { name: 'D', wave: '0...1..0.....1.', node: '....d..g...' },
    { name: 'E', wave: '0....10.......1', node: '.....ef....' }],
    edge: ['a~b t1', 'c-~a t2', 'c-~>d time 3', 'd~-e', 'e~>f', 'f->g', 'g-~>h', 'h~>i some text', 'h~->j'] },
  { signal: [
    { name: 'A', wave: '01..0..', node: '.a..e..' },
    { name: 'B', wave: '0.1..0.', node: '..b..d.', phase: 0.5 },
    { name: 'C', wave: '0..1..0', node: '...c..f' },
    { node: '...g..h' }, { node: '...I..J', phase: 0.5 },
    { name: 'D', wave: '0..1..0', phase: 0.5 }],
    edge: ['b-|a t1', 'a-|c t2', 'b-|-c t3', 'c-|->e t4', 'e-|>f more text', 'e|->d t6', 'c-g', 'f-h', 'g<->h 3 ms', 'I+J 5 ms'] },
  { signal: [
    { name: 'clk', wave: 'p.....|...' },
    { name: 'Data', wave: 'x.345x|=.x', data: ['head', 'body', 'tail', 'data'] }],
    config: { hscale: 2 } },
  { signal: [
    { name: 'clk', wave: 'p...........' },
    { name: 'd', wave: 'x.2.3.4.5.x.', data: 'a b c d', phase: -0.3 }],
    config: { hscale: 1, hbounds: [2, 8], skin: 'narrow', marks: false, arcFontSize: 14 },
    head: { tick: 3 }, foot: { tock: ['a', 'b', 'c'], text: 'x' } },
  { signal: [
    { name: 'sub', wave: '0.<1010>.x<2.3.>4', data: 'a b c' },
    { name: 'ou', wave: '0.1.0.1.', over: '.1..0.2.', under: '3...0' },
    { name: 'pw', wave: ['pw', { d: 'm 0 0 l 1 1 h 2 v -1' }] }],
    gaps: '. 1 . 2 3 [ ] ( ) )( (( )) s' },
  { signal: [{ name: 'it\'s "q" \\ <b>bold</b>', wave: '0', data: ['a b', ''] }, [], ['only']], extra: { keep: [1, 2, { a: null }], t: true } },
];
