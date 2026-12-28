/** Rechnet Grundrechenarten mit Klammern aus, mit Komma oder Punkt als Dezimalzeichen. Ein Punkt vor genau drei Ziffern trennt Tausender, außer hinter einer Null: 0.035. Modelle verrechnen sich, der Code nicht. */
export function calculate(expression: string): number {
  const tokens = expression.replace(/€/g, '').replace(/[×x]/g, '*').replace(/[÷:]/g, '/').replace(/[−–]/g, '-').match(/[1-9]\d{0,2}(?:\.\d{3})+(?!\d)(?:,\d+)?|\d+(?:[.,]\d+)?|[-+*/()%]|\S/g) ?? [];
  let at = 0;
  const fail = (): never => { throw new Error(`„${expression}“ kann ich nicht ausrechnen. Es gehen Zahlen, + - * / %, und Klammern.`); };
  const factor = (): number => {
    const token = tokens[at++];
    if (token === '-') return -factor();
    let value: number;
    if (token === '(') { value = sum(); if (tokens[at++] !== ')') fail(); }
    else if (token && /^\d/.test(token)) value = Number(/^[1-9]\d{0,2}(?:\.\d{3})+$/.test(token) || token.includes(',') ? token.replaceAll('.', '').replace(',', '.') : token);
    else return fail();
    while (tokens[at] === '%') { at++; value /= 100; }
    return value;
  };
  const product = (): number => { let value = factor(); while (tokens[at] === '*' || tokens[at] === '/') value = tokens[at++] === '*' ? value * factor() : value / factor(); return value; };
  const sum = (): number => { let value = product(); while (tokens[at] === '+' || tokens[at] === '-') value = tokens[at++] === '+' ? value + product() : value - product(); return value; };
  const result = sum();
  if (at < tokens.length || !Number.isFinite(result)) fail();
  return Math.round((result + Number.EPSILON) * 1e6) / 1e6;
}
