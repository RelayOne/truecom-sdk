import { stableStringify } from '../src/audit-chain';
import * as fs from 'fs';
import * as path from 'path';

interface TestVector {
  input: unknown;
  expected: string;
}

describe('stableStringify', () => {
  const vectorsPath = path.resolve(__dirname, '../../../data/test-vectors/stable-stringify-vectors.json');
  const vectors: TestVector[] = JSON.parse(fs.readFileSync(vectorsPath, 'utf-8'));

  it.each(vectors.map((v, i) => [i, v.input, v.expected]))(
    'vector %i matches expected output',
    (i, input, expected) => {
      expect(stableStringify(input)).toBe(expected);
    },
  );
});
