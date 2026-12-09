// release/SHA256SUMS.txt 를 현재 있는 배포 파일 기준으로 다시 쓴다.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function writeSums(rel) {
    const files = readdirSync(rel).filter((f) => f !== 'SHA256SUMS.txt' && !f.startsWith('.')).sort();
    const sum = (f) => createHash('sha256').update(readFileSync(join(rel, f))).digest('hex') + '  ' + f;
    writeFileSync(join(rel, 'SHA256SUMS.txt'), files.map(sum).join('\n') + '\n');
}
