import { toCsv } from './csv';

describe('toCsv', () => {
  it('quotes commas, quotes and new lines', () => {
    expect(toCsv(['a', 'b'], [['x,y', 'say "hi"']])).toBe('a,b\r\n"x,y","say ""hi"""\r\n');
  });

  it('neutralises spreadsheet formulas', () => {
    expect(toCsv(['a'], [['=SUM(A1)']])).toBe("a\r\n'=SUM(A1)\r\n");
  });

  it('writes empty cells for null values', () => {
    expect(toCsv(['a', 'b'], [[null, 3]])).toBe('a,b\r\n,3\r\n');
  });
});
