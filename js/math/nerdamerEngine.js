/**
 * Análise simbólica imediata via Nerdamer para derivadas parciais de 1ª e 2ª ordem
 * e discriminante da Hessiana, com fallback numérico por diferenças finitas centrais.
 */

import { validateAndCompile } from './exprEvaluator.js';
import {
  asciiToLatex,
  fromNerdamerToAscii,
  normalizeNerdamerLatex,
  toNerdamerExpr,
} from './latexParser.js';

function createNumericalDerivatives(fFn) {
  const h = 1e-4;
  const h2 = h * h;

  const fx = (x, y) => (fFn(x + h, y) - fFn(x - h, y)) / (2 * h);
  const fy = (x, y) => (fFn(x, y + h) - fFn(x, y - h)) / (2 * h);
  const fxx = (x, y) => (fFn(x + h, y) - 2 * fFn(x, y) + fFn(x - h, y)) / h2;
  const fyy = (x, y) => (fFn(x, y + h) - 2 * fFn(x, y) + fFn(x, y - h)) / h2;
  const fxy = (x, y) => (
    fFn(x + h, y + h) - fFn(x + h, y - h) - fFn(x - h, y + h) + fFn(x - h, y - h)
  ) / (4 * h2);
  const hessianD = (x, y) => fxx(x, y) * fyy(x, y) - fxy(x, y) ** 2;

  return { fx, fy, fxx, fyy, fxy, hessianD };
}

function tryDerivativeFromNerdamer(nerdExpr, variable, fallbackFn, fallbackLatex) {
  try {
    const n = window.nerdamer;
    const deriv = n.diff(nerdExpr, variable);
    const text = deriv.text();
    const ascii = fromNerdamerToAscii(text);
    const compiled = validateAndCompile(ascii);
    const latex = normalizeNerdamerLatex(deriv.toTeX());

    if (compiled.ok) {
      return {
        nerdObj: deriv,
        ascii,
        latex,
        fn: compiled.fn,
        symbolic: true,
      };
    }
  } catch {
    // Segue para fallback numérico
  }

  return {
    nerdObj: null,
    ascii: '',
    latex: fallbackLatex,
    fn: fallbackFn,
    symbolic: false,
  };
}

/**
 * Analisa uma função `f(x, y)` em ASCII e retorna avaliadores e LaTeX das derivadas.
 */
export function analyzeFunction(asciiExpr) {
  const base = validateAndCompile(asciiExpr);
  if (!base.ok) {
    return base;
  }

  const num = createNumericalDerivatives(base.fn);
  const hasNerdamer = typeof window !== 'undefined' && typeof window.nerdamer === 'function';

  let exprLatex = asciiToLatex(asciiExpr);
  let fx = { ascii: '', latex: '\\text{numérico}', fn: num.fx, symbolic: false };
  let fy = { ascii: '', latex: '\\text{numérico}', fn: num.fy, symbolic: false };
  let fxx = { ascii: '', latex: '\\text{numérico}', fn: num.fxx, symbolic: false };
  let fyy = { ascii: '', latex: '\\text{numérico}', fn: num.fyy, symbolic: false };
  let fxy = { ascii: '', latex: '\\text{numérico}', fn: num.fxy, symbolic: false };
  let hessianD = { ascii: '', latex: 'f_{xx} f_{yy} - (f_{xy})^2', fn: num.hessianD, symbolic: false };
  let symbolicOk = false;

  if (hasNerdamer) {
    try {
      const nerdInput = toNerdamerExpr(asciiExpr);
      const parsed = window.nerdamer(nerdInput);
      exprLatex = normalizeNerdamerLatex(parsed.toTeX());

      fx = tryDerivativeFromNerdamer(nerdInput, 'x', num.fx, '\\text{numérico}');
      fy = tryDerivativeFromNerdamer(nerdInput, 'y', num.fy, '\\text{numérico}');

      if (fx.symbolic) {
        fxx = tryDerivativeFromNerdamer(fx.nerdObj, 'x', num.fxx, '\\text{numérico}');
        fxy = tryDerivativeFromNerdamer(fx.nerdObj, 'y', num.fxy, '\\text{numérico}');
      }
      if (fy.symbolic) {
        fyy = tryDerivativeFromNerdamer(fy.nerdObj, 'y', num.fyy, '\\text{numérico}');
      }

      if (fxx.symbolic && fyy.symbolic && fxy.symbolic) {
        try {
          const dExpr = window.nerdamer(`(${fxx.nerdObj.text()})*(${fyy.nerdObj.text()})-(${fxy.nerdObj.text()})^2`);
          const dAscii = fromNerdamerToAscii(dExpr.text());
          const dCompiled = validateAndCompile(dAscii);
          if (dCompiled.ok) {
            hessianD = {
              ascii: dAscii,
              latex: normalizeNerdamerLatex(dExpr.toTeX()),
              fn: dCompiled.fn,
              symbolic: true,
            };
          }
        } catch {
          hessianD = {
            ascii: '',
            latex: 'f_{xx} f_{yy} - (f_{xy})^2',
            fn: (x, y) => fxx.fn(x, y) * fyy.fn(x, y) - fxy.fn(x, y) ** 2,
            symbolic: false,
          };
        }
      }

      symbolicOk = fx.symbolic && fy.symbolic;
    } catch {
      symbolicOk = false;
    }
  }

  return {
    ok: true,
    exprAscii: asciiExpr,
    exprLatex,
    fFn: base.fn,
    domainDescription: base.domainDescription,
    variables: base.variables,
    symbolicOk,
    fx,
    fy,
    fxx,
    fyy,
    fxy,
    hessianD,
  };
}
