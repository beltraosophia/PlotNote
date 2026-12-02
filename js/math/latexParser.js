/**
 * Conversão bidirecional entre LaTeX (produzido pelo MathLive) e expressões
 * matemáticas ASCII padronizadas, além de adaptações para o Nerdamer.
 */

const KNOWN_FUNCTIONS = [
  'arcsin', 'arccos', 'arctan',
  'sinh', 'cosh', 'tanh',
  'asin', 'acos', 'atan',
  'log10', 'sqrt', 'cbrt',
  'sin', 'cos', 'tan',
  'sec', 'csc', 'cot',
  'exp', 'abs', 'ln', 'log',
];

/**
 * Extrai o conteúdo balanceado de chaves `{...}` a partir de um índice.
 */
function readBracedGroup(str, startIdx) {
  if (str[startIdx] !== '{') return null;
  let depth = 0;
  for (let i = startIdx; i < str.length; i++) {
    if (str[i] === '{') depth++;
    else if (str[i] === '}') {
      depth--;
      if (depth === 0) {
        return { content: str.slice(startIdx + 1, i), endIdx: i + 1 };
      }
    }
  }
  return null;
}

/**
 * Lê um argumento opcional entre colchetes `[...]` a partir de um índice.
 */
function readBracketGroup(str, startIdx) {
  if (str[startIdx] !== '[') return null;
  let depth = 0;
  for (let i = startIdx; i < str.length; i++) {
    if (str[i] === '[') depth++;
    else if (str[i] === ']') {
      depth--;
      if (depth === 0) {
        return { content: str.slice(startIdx + 1, i), endIdx: i + 1 };
      }
    }
  }
  return null;
}

/**
 * Substitui recursivamente comandos LaTeX com chaves (`\frac`, `\sqrt`, `\abs`, `\operatorname`).
 */
function replaceLatexCommands(input) {
  let s = input;
  let guard = 0;

  while (guard < 40) {
    guard++;
    let changed = false;

    // \frac{a}{b} ou \dfrac{a}{b} ou \tfrac{a}{b}
    const fracMatch = /\\(?:d|t)?frac\s*/.exec(s);
    if (fracMatch) {
      const numStart = fracMatch.index + fracMatch[0].length;
      const num = readBracedGroup(s, numStart);
      if (num) {
        let denStart = num.endIdx;
        while (s[denStart] === ' ') denStart++;
        const den = readBracedGroup(s, denStart);
        if (den) {
          s = s.slice(0, fracMatch.index)
            + `((${num.content})/(${den.content}))`
            + s.slice(den.endIdx);
          changed = true;
          continue;
        }
      }
    }

    // \sqrt[n]{a} ou \sqrt{a}
    const sqrtMatch = /\\sqrt\s*/.exec(s);
    if (sqrtMatch) {
      let cursor = sqrtMatch.index + sqrtMatch[0].length;
      const nth = readBracketGroup(s, cursor);
      if (nth) {
        cursor = nth.endIdx;
        while (s[cursor] === ' ') cursor++;
      }
      const rad = readBracedGroup(s, cursor);
      if (rad) {
        const replacement = nth
          ? `((${rad.content})^(1/(${nth.content})))`
          : `sqrt(${rad.content})`;
        s = s.slice(0, sqrtMatch.index) + replacement + s.slice(rad.endIdx);
        changed = true;
        continue;
      }
    }

    // \operatorname{...} ou \mathrm{...} ou \text{...}
    const opMatch = /\\(?:operatorname|mathrm|text)\s*/.exec(s);
    if (opMatch) {
      const grp = readBracedGroup(s, opMatch.index + opMatch[0].length);
      if (grp) {
        s = s.slice(0, opMatch.index) + grp.content + s.slice(grp.endIdx);
        changed = true;
        continue;
      }
    }

    // \abs{...}
    const absMatch = /\\abs\s*/.exec(s);
    if (absMatch) {
      const grp = readBracedGroup(s, absMatch.index + absMatch[0].length);
      if (grp) {
        s = s.slice(0, absMatch.index) + `abs(${grp.content})` + s.slice(grp.endIdx);
        changed = true;
        continue;
      }
    }

    if (!changed) break;
  }

  return s;
}

/**
 * Converte potenciação LaTeX (`base^{exp}`) preservando precedência com parênteses.
 */
function replaceBracedExponents(input) {
  let s = input;
  let idx = s.indexOf('^{');
  let guard = 0;

  while (idx !== -1 && guard < 40) {
    guard++;
    const grp = readBracedGroup(s, idx + 1);
    if (!grp) break;
    const expClean = grp.content.trim();
    s = s.slice(0, idx) + `^(${expClean})` + s.slice(grp.endIdx);
    idx = s.indexOf('^{');
  }
  return s;
}

/**
 * Insere multiplicação implícita segura sem quebrar identificadores de funções.
 */
function insertImplicitMultiplication(expr) {
  // Protege nomes de funções conhecidas e constantes com tokens temporários
  const tokens = [];
  const sortedFuncs = [...KNOWN_FUNCTIONS, 'pi'].sort((a, b) => b.length - a.length);
  const funcRegex = new RegExp(`\\b(${sortedFuncs.join('|')})\\b`, 'g');

  // Primeiro separa casos como `2sin(x)` ou `xsin(y)` -> `2*sin(x)`, `x*sin(y)`
  let s = expr;
  const funcInlineRegex = new RegExp(`([0-9xy\\)])(${KNOWN_FUNCTIONS.join('|')})(?=\\s*\\()`, 'g');
  s = s.replace(funcInlineRegex, '$1*$2');

  // Marca palavras reservadas (funções e pi)
  s = s.replace(funcRegex, (match) => {
    const id = `__TOK${tokens.length}__`;
    tokens.push(match);
    return id;
  });

  // Multiplicação implícita entre número/variável/fecha-parêntese e variável/abre-parêntese/token
  s = s.replace(/(\d)([xy])/g, '$1*$2');
  s = s.replace(/(\d)\(/g, '$1*(');
  s = s.replace(/(\d)(__TOK\d+__)/g, '$1*$2');
  s = s.replace(/([xy])([xy])/g, '$1*$2');
  s = s.replace(/([xy])([xy])/g, '$1*$2'); // Segunda passagem para sequências como `xyx`
  s = s.replace(/([xy])(\d)/g, '$1*$2');
  s = s.replace(/([xy])\(/g, '$1*(');
  s = s.replace(/([xy])(__TOK\d+__)/g, '$1*$2');
  s = s.replace(/\)\(/g, ')*(');
  s = s.replace(/\)([0-9xy])/g, ')*$1');
  s = s.replace(/\)(__TOK\d+__)/g, ')*$1');
  s = s.replace(/(__TOK\d+__)([0-9xy\(])/g, (m, tok, next) => {
    const original = tokens[Number(tok.slice(5, -2))];
    if (original === 'pi') return `${tok}*${next}`;
    return `${tok}${next}`;
  });

  // Trata exponencial `e` como constante separada de letras vizinhas
  s = s.replace(/(\d)e\b/g, '$1*e');
  s = s.replace(/([xy\)])e\b/g, '$1*e');
  s = s.replace(/\be([xy\(])/g, 'e*$1');

  // Restaura tokens protegidos
  s = s.replace(/__TOK(\d+)__/g, (_, idx) => tokens[Number(idx)]);
  return s;
}

/**
 * Converte uma string LaTeX (do MathLive ou manual) ou ASCII em expressão ASCII padronizada.
 */
export function latexToAscii(rawInput) {
  if (!rawInput || typeof rawInput !== 'string') return '';

  let s = rawInput.trim();

  // Remove declaração inicial `f(x,y)=` ou `z=`
  s = s.replace(/^(?:f\s*\(\s*x\s*,\s*y\s*\)|z)\s*=\s*/i, '');

  // Normaliza caracteres Unicode comuns
  s = s
    .replace(/[−–—]/g, '-')
    .replace(/[·×]/g, '*')
    .replace(/÷/g, '/')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/π/g, '\\pi')
    .replace(/√/g, '\\sqrt');

  // Remove comandos de formatação LaTeX sem valor semântico
  s = s
    .replace(/\\left/g, '')
    .replace(/\\right/g, '')
    .replace(/\\displaystyle/g, '')
    .replace(/\\placeholder\{[^}]*\}/g, '')
    .replace(/\\[,;:! ]/g, ' ');

  // Comandos estruturados (\frac, \sqrt, \abs, \operatorname)
  s = replaceLatexCommands(s);

  // Converte barras verticais |...| simples para abs(...)
  s = s.replace(/\|([^|]+)\|/g, 'abs($1)');

  // Potências trigonométricas comuns: \sin^2(x) -> (sin(x))^2
  s = s.replace(/\\(sin|cos|tan|sec|csc|cot|sinh|cosh|tanh)\^\{?([0-9]+)\}?\s*\(([^()]+)\)/g, '($1($3))^$2');

  // Nomes de funções e símbolos LaTeX
  s = s
    .replace(/\\cdot/g, '*')
    .replace(/\\times/g, '*')
    .replace(/\\div/g, '/')
    .replace(/\\pi\b/g, 'pi')
    .replace(/\\exponentialE\b/g, 'e')
    .replace(/\\arcsin\b/g, 'asin')
    .replace(/\\arccos\b/g, 'acos')
    .replace(/\\arctan\b/g, 'atan')
    .replace(/\\sinh\b/g, 'sinh')
    .replace(/\\cosh\b/g, 'cosh')
    .replace(/\\tanh\b/g, 'tanh')
    .replace(/\\sin\b/g, 'sin')
    .replace(/\\cos\b/g, 'cos')
    .replace(/\\tan\b/g, 'tan')
    .replace(/\\sec\b/g, 'sec')
    .replace(/\\csc\b/g, 'csc')
    .replace(/\\cot\b/g, 'cot')
    .replace(/\\ln\b/g, 'ln')
    .replace(/\\log_\{?10\}?/g, 'log10')
    .replace(/\\log\b/g, 'ln')
    .replace(/\\exp\b/g, 'exp');

  // Sinônimos comuns em português
  s = s
    .replace(/\barcsen\b/g, 'asin')
    .replace(/\barctg\b/g, 'atan')
    .replace(/\bsen\b/g, 'sin')
    .replace(/\btg\b/g, 'tan');

  // Expoentes entre chaves e chaves residuais
  s = replaceBracedExponents(s);
  s = s.replace(/\{/g, '(').replace(/\}/g, ')');

  // Remove espaços redundantes e normaliza multiplicação implícita
  s = s.replace(/\s+/g, '');
  s = insertImplicitMultiplication(s);

  // Normaliza sinais duplicados simples
  s = s.replace(/\+\+/g, '+').replace(/--/g, '+');
  return s;
}

/**
 * Converte uma expressão ASCII para LaTeX limpo para exibição no MathLive/KaTeX.
 */
export function asciiToLatex(ascii) {
  if (!ascii || typeof ascii !== 'string') return '';
  let s = ascii.trim();

  // exp(u) -> e^{u} quando possível para leitura natural
  s = s
    .replace(/\bpi\b/g, '\\pi')
    .replace(/\basin\(/g, '\\arcsin(')
    .replace(/\bacos\(/g, '\\arccos(')
    .replace(/\batan\(/g, '\\arctan(')
    .replace(/\bsinh\(/g, '\\sinh(')
    .replace(/\bcosh\(/g, '\\cosh(')
    .replace(/\btanh\(/g, '\\tanh(')
    .replace(/\bsin\(/g, '\\sin(')
    .replace(/\bcos\(/g, '\\cos(')
    .replace(/\btan\(/g, '\\tan(')
    .replace(/\bsec\(/g, '\\sec(')
    .replace(/\bcsc\(/g, '\\csc(')
    .replace(/\bcot\(/g, '\\cot(')
    .replace(/\bln\(/g, '\\ln(')
    .replace(/\blog10\(/g, '\\log_{10}(')
    .replace(/\bexp\(/g, '\\exp(')
    .replace(/\bsqrt\(([^()]+)\)/g, '\\sqrt{$1}')
    .replace(/\*/g, ' \\cdot ');

  return s;
}

/**
 * Converte chamadas `log10(arg)` com parênteses balanceados para `(log(arg)/log(10))`.
 */
function replaceLog10ForNerdamer(expr) {
  let s = expr;
  let guard = 0;
  while (guard < 20) {
    guard++;
    const match = /\blog10\s*\(/.exec(s);
    if (!match) break;
    const openIdx = match.index + match[0].length - 1;
    let depth = 0;
    let closeIdx = -1;
    for (let i = openIdx; i < s.length; i++) {
      if (s[i] === '(') depth++;
      else if (s[i] === ')') {
        depth--;
        if (depth === 0) {
          closeIdx = i;
          break;
        }
      }
    }
    if (closeIdx === -1) break;
    const arg = s.slice(openIdx + 1, closeIdx);
    s = s.slice(0, match.index) + `(log(${arg})/log(10))` + s.slice(closeIdx + 1);
  }
  return s;
}

/**
 * Adapta expressão ASCII do PlotNote para sintaxe esperada pelo Nerdamer (`ln` -> `log`).
 */
export function toNerdamerExpr(ascii) {
  const withLog10 = replaceLog10ForNerdamer(String(ascii || ''));
  return withLog10.replace(/\bln\s*\(/g, 'log(');
}

/**
 * Converte expressão retornada pelo Nerdamer para o padrão ASCII do PlotNote (`log` -> `ln`).
 */
export function fromNerdamerToAscii(nerdamerText) {
  return String(nerdamerText || '')
    .replace(/\blog\s*\(/g, 'ln(')
    .replace(/\s+/g, '');
}

/**
 * Ajusta LaTeX retornado pelo Nerdamer para notação padrão em português (`\ln`, sem `*`).
 */
export function normalizeNerdamerLatex(latex) {
  if (!latex) return '0';
  return String(latex)
    .replace(/\\log/g, '\\ln')
    .replace(/\\cdot/g, ' \\cdot ');
}
