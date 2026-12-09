export const EXAMPLES = [
    { title: '기본: 클록 + 데이터 + 요청', doc: { signal: [
        { name: 'clk', wave: 'p.....|...' },
        { name: 'Data', wave: 'x.345x|=.x', data: ['head', 'body', 'tail', 'data'] },
        { name: 'Request', wave: '0.1..0|1.0' },
        {},
        { name: 'Acknowledge', wave: '1.....|01.' }
    ] } },
    { title: '모든 파형 상태', doc: { signal: [
        { name: 'pclk', wave: 'p.......' }, { name: 'Pclk', wave: 'P.......' },
        { name: 'nclk', wave: 'n.......' }, { name: 'Nclk', wave: 'N.......' },
        {},
        { name: 'levels', wave: '01.zx=ud' },
        { name: 'edges', wave: 'lhlHLhl.' },
        { name: 'colors', wave: '23456789', data: '2 3 4 5 6 7 8 9' }
    ] } },
    { title: '그룹 (Master / Slave)', doc: { signal: [
        { name: 'clk', wave: 'p..Pp..P' },
        ['Master',
            ['ctrl', { name: 'write', wave: '01.0....' }, { name: 'read', wave: '0...1..0' }],
            { name: 'addr', wave: 'x3.x4..x', data: 'A1 A2' },
            { name: 'wdata', wave: 'x3.x....', data: 'D1' }
        ],
        {},
        ['Slave',
            ['ctrl', { name: 'ack', wave: 'x01x0.1x' }],
            { name: 'rdata', wave: 'x.....4x', data: 'Q2' }
        ]
    ] } },
    { title: 'period / phase (DDR)', doc: { signal: [
        { name: 'CK', wave: 'P.......', period: 2 },
        { name: 'CMD', wave: 'x.3x=x4x=x=x=x=x', data: 'RAS NOP CAS NOP NOP NOP NOP', phase: 0.5 },
        { name: 'ADDR', wave: 'x.=x..=x........', data: 'ROW COL', phase: 0.5 },
        { name: 'DQS', wave: 'z.......0.1010z.' },
        { name: 'DQ', wave: 'z.........5555z.', data: 'D0 D1 D2 D3' }
    ] } },
    { title: '화살표 (곡선)', doc: { signal: [
        { name: 'A', wave: '01........0....', node: '.a........j' },
        { name: 'B', wave: '0.1.......0.1..', node: '..b.......i' },
        { name: 'C', wave: '0..1....0...1..', node: '...c....h..' },
        { name: 'D', wave: '0...1..0.....1.', node: '....d..g...' },
        { name: 'E', wave: '0....10.......1', node: '.....ef....' }
    ], edge: ['a~b t1', 'c-~a t2', 'c-~>d time 3', 'd~-e', 'e~>f', 'f->g', 'g-~>h', 'h~>i some text', 'h~->j'] } },
    { title: '화살표 (직각) + 숨은 노드', doc: { signal: [
        { name: 'A', wave: '01..0..', node: '.a..e..' },
        { name: 'B', wave: '0.1..0.', node: '..b..d.', phase: 0.5 },
        { name: 'C', wave: '0..1..0', node: '...c..f' },
        { node: '...g..h' },
        { node: '...I..J', phase: 0.5 },
        { name: 'D', wave: '0..1..0', phase: 0.5 }
    ], edge: ['b-|a t1', 'a-|c t2', 'b-|-c t3', 'c-|->e t4', 'e-|>f more text', 'e|->d t6', 'c-g', 'f-h', 'g<->h 3 ms', 'I+J 5 ms'] } },
    { title: 'head / foot / tick / tock', doc: { signal: [
        { name: 'clk', wave: 'p....' },
        { name: 'Data', wave: 'x345x', data: 'a b c' },
        { name: 'Request', wave: '01..0' }
    ], head: { text: 'WaveDrom example', tick: 0, every: 2 }, foot: { text: 'Figure 100', tock: 9 } } },
    { title: 'hscale / skin 설정', doc: { signal: [
        { name: 'clk', wave: 'p.....|...' },
        { name: 'Data', wave: 'x.345x|=.x', data: ['head', 'body', 'tail', 'data'] },
        { name: 'Request', wave: '0.1..0|1.0' }
    ], config: { hscale: 2, skin: 'narrow' } } },
    { title: '서브사이클 · over/under · 세로 마커', doc: { signal: [
        { name: 'clk', wave: 'p.......' },
        { name: 'sub', wave: '0.<1010>0.<2.3.>4.', data: 'a b c' },
        { name: 'bus', wave: 'x.=...x.', data: 'burst', over: '..1...0', under: '..4...0' }
    ], gaps: '. . . . 1 . ((' } }
];
