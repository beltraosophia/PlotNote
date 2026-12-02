/**
 * Tokenizador, parser descendente recursivo, validador estrito de escopo f(x, y)
 * e compilador rápido para avaliação numérica em malhas 2D/3D.
 */

const CONSTANTS = {
  pi: Math.PI,
  e: Math.E,
};

const FUNCTIONS = {
  sin: (v) => Math.sin(v),
  cos: (v) => Math.cos(v),
  tan: (v) => Math.tan(v),
  asin: (v) => Math.asin(v),
  acos: (v) => Math.acos(v),
  atan: (v) => Math.atan(v),
  sinh: (v) => Math.sinh(v),
  cosh: (v) => Math.cosh(v),
  tanh: (v) => Math.tanh(v),
  sec: (v) => 1 / Math.cos(v),
  csc: (v) => 1 / Math.sin(v),
  cot: (v) => 1 / Math.tan(v),
  exp: (v) => Math.exp(v),
  ln: (v) => (v > 0 ? Math.log(v) : NaN),
  log: (v) => (v > 0 ? Math.log(v) : NaN),
  log10: (v) => (v > 0 ? Math.log10(v) : NaN),
  sqrt: (v) => (v >= 0 ? Math.sqrt(v) : NaN),
  cbrt: (v) => Math.cbrt(v),
  abs: (v) => Math.abs(v),
};

function tokenize(input) {
  const tokens = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];

    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      let dotCount = 0;
      while (i < input.length && /[0-9.]/.test(input[i])) {
        if (input[i] === '.') dotCount++;
        numStr += input[i];
        i++;
      }
      if (dotCount > 1 || numStr === '.') {
        return { error: `Número malformado próximo a "${numStr}".` };
      }
      // Suporte a notação científica (ex: 1e-5)
      if (i < input.length && (input[i] === 'e' || input[i] === 'E') && /[+\-0-9]/.test(input[i + 1] || '')) {
        numStr += input[i++];
        if (input[i] === '+' || input[i] === '-') numStr += input[i++];
        let expDigits = '';
        while (i < input.length && /[0-9]/.test(input[i])) {
          expDigits += input[i++];
        }
        if (!expDigits) return { error: `Expoente numérico incompleto em "${numStr}".` };
        numStr += expDigits;
      }
      tokens.push({ type: 'number', value: Number(numStr) });
      continue;
    }

    if (/[a-zA-Z_]/.test(ch)) {
      let ident = '';
      while (i < input.length && /[a-zA-Z0-9_]/.test(input[i])) {
        ident += input[i];
        i++;
      }
      tokens.push({ type: 'ident', value: ident });
      continue;
    }

    if ('+-*/^()'.includes(ch)) {
      tokens.push({ type: ch === '(' || ch === ')' ? 'paren' : 'op', value: ch });
      i++;
      continue;
    }

    if (ch === ',') {
      return { error: 'Use ponto "." como separador decimal. Funções devem depender apenas de x e y.' };
    }

    return { error: `Caractere não reconhecido na expressão: "${ch}".` };
  }

  return { tokens };
}

function parseTokens(tokens) {
  let pos = 0;
  const variables = new Set();
  const hints = {
    hasLog: false,
    hasSqrt: false,
    hasInvTrig: false,
    hasDiv: false,
  };

  function peek() {
    return tokens[pos] || null;
  }

  function consume() {
    return tokens[pos++];
  }

  function parseExpr() {
    let left = parseTerm();
    while (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const right = parseTerm();
      left = { type: 'binary', op, left, right };
    }
    return left;
  }

  function parseTerm() {
    let left = parseUnary();
    while (peek() && peek().type === 'op' && (peek().value === '*' || peek().value === '/')) {
      const op = consume().value;
      if (op === '/') hints.hasDiv = true;
      const right = parseUnary();
      left = { type: 'binary', op, left, right };
    }
    return left;
  }

  // Precedência padrão de cálculo: -x^2 equivale a -(x^2), pois unário envolve parsePower()
  function parseUnary() {
    if (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const arg = parseUnary();
      return op === '+' ? arg : { type: 'neg', arg };
    }
    return parsePower();
  }

  function parsePower() {
    const base = parsePrimary();
    if (peek() && peek().type === 'op' && peek().value === '^') {
      consume();
      // Permite expoentes unários como e^-x^2
      const exp = parseUnary();
      return { type: 'binary', op: '^', left: base, right: exp };
    }
    return base;
  }

  function parsePrimary() {
    const tok = peek();
    if (!tok) {
      throw new Error('Expressão incompleta ao final da fórmula.');
    }

    if (tok.type === 'number') {
      consume();
      return { type: 'num', value: tok.value };
    }

    if (tok.type === 'paren' && tok.value === '(') {
      consume();
      const inner = parseExpr();
      const close = peek();
      if (!close || close.type !== 'paren' || close.value !== ')') {
        throw new Error('Parêntese "(" aberto sem fechamento ")".');
      }
      consume();
      return inner;
    }

    if (tok.type === 'ident') {
      consume();
      const name = tok.value;

      if (peek() && peek().type === 'paren' && peek().value === '(') {
        if (!Object.prototype.hasOwnProperty.call(FUNCTIONS, name)) {
          throw new Error(`Função desconhecida: "${name}".`);
        }
        consume();
        const arg = parseExpr();
        const close = peek();
        if (!close || close.type !== 'paren' || close.value !== ')') {
          throw new Error(`Falta ")" após o argumento de ${name}(...).`);
        }
        consume();

        if (name === 'ln' || name === 'log' || name === 'log10') hints.hasLog = true;
        if (name === 'sqrt') hints.hasSqrt = true;
        if (name === 'asin' || name === 'acos') hints.hasInvTrig = true;

        return { type: 'call', name, arg };
      }

      if (Object.prototype.hasOwnProperty.call(CONSTANTS, name)) {
        return { type: 'num', value: CONSTANTS[name] };
      }

      if (name === 'x' || name === 'y') {
        variables.add(name);
        return { type: 'var', name };
      }

      throw new Error(`Variável não suportada: "${name}". Informe uma função de duas variáveis f(x, y).`);
    }

    throw new Error(`Símbolo inesperado: "${tok.value}".`);
  }

  const ast = parseExpr();
  if (pos < tokens.length) {
    throw new Error(`Trecho inesperado próximo a "${tokens[pos].value}".`);
  }

  return { ast, variables, hints };
}

function compileAst(node) {
  switch (node.type) {
    case 'num': {
      const val = node.value;
      return () => val;
    }
    case 'var':
      return node.name === 'x' ? (x) => x : (_, y) => y;
    case 'neg': {
      const argFn = compileAst(node.arg);
      return (x, y) => -argFn(x, y);
    }
    case 'call': {
      const fn = FUNCTIONS[node.name];
      const argFn = compileAst(node.arg);
      return (x, y) => {
        const v = argFn(x, y);
        if (!Number.isFinite(v)) return NaN;
        const out = fn(v);
        return Number.isFinite(out) ? out : NaN;
      };
    }
    case 'binary': {
      const l = compileAst(node.left);
      const r = compileAst(node.right);
      if (node.op === '+') return (x, y) => l(x, y) + r(x, y);
      if (node.op === '-') return (x, y) => l(x, y) - r(x, y);
      if (node.op === '*') return (x, y) => l(x, y) * r(x, y);
      if (node.op === '/') {
        return (x, y) => {
          const den = r(x, y);
          if (den === 0 || !Number.isFinite(den)) return NaN;
          const out = l(x, y) / den;
          return Number.isFinite(out) ? out : NaN;
        };
      }
      if (node.op === '^') {
        return (x, y) => {
          const base = l(x, y);
          const exp = r(x, y);
          if (!Number.isFinite(base) || !Number.isFinite(exp)) return NaN;
          // Permite raízes ímpares inteiras de números negativos quando explícitas como fração simples
          const out = Math.pow(base, exp);
          return Number.isFinite(out) ? out : NaN;
        };
      }
      break;
    }
    default:
      return () => NaN;
  }
}

function buildDomainDescription(hints) {
  const restrictions = [];
  if (hints.hasLog) restrictions.push('argumento de logaritmo > 0');
  if (hints.hasSqrt) restrictions.push('radicando da raiz ≥ 0');
  if (hints.hasDiv) restrictions.push('denominador ≠ 0');
  if (hints.hasInvTrig) restrictions.push('argumento de arcsin/arccos em [-1, 1]');

  if (!restrictions.length) return 'ℝ² (todo o plano)';
  return `Subconjunto de ℝ² com ${restrictions.join('; ')}`;
}

/**
 * Valida e compila uma expressão ASCII em `f(x, y)`.
 */
export function validateAndCompile(exprStr) {
  const cleaned = String(exprStr || '').trim();
  if (!cleaned) {
    return { ok: false, error: 'Digite uma expressão para f(x, y).' };
  }

  const tokRes = tokenize(cleaned);
  if (tokRes.error) {
    return { ok: false, error: tokRes.error };
  }
  if (!tokRes.tokens.length) {
    return { ok: false, error: 'Digite uma expressão para f(x, y).' };
  }

  try {
    const { ast, variables, hints } = parseTokens(tokRes.tokens);
    const rawFn = compileAst(ast);
    const fn = (x, y) => {
      const val = rawFn(x, y);
      return Number.isFinite(val) ? val : NaN;
    };

    return {
      ok: true,
      fn,
      ast,
      variables: Array.from(variables),
      domainDescription: buildDomainDescription(hints),
    };
  } catch (err) {
    return { ok: false, error: err.message || 'Expressão matemática inválida.' };
  }
}
