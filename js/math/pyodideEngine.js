/**
 * Carregador sob demanda (lazy load) de Pyodide v0.26.4 + SymPy via CDN
 * para resolução simbólica exata de derivadas, pontos críticos e Lagrange.
 */

const PYODIDE_BASE = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/';
const PYODIDE_SCRIPT = `${PYODIDE_BASE}pyodide.js`;

let pyodideInstance = null;
let loadingPromise = null;
let sympyState = { status: 'idle', percent: 0, message: 'Nerdamer ativo' };

const stateListeners = new Set();

function emitSympyState(next) {
  sympyState = { ...sympyState, ...next };
  for (const fn of stateListeners) {
    fn(sympyState);
  }
}

export function getSympyState() {
  return sympyState;
}

export function onSympyStateChange(fn) {
  stateListeners.add(fn);
  return () => stateListeners.delete(fn);
}

function loadExternalScript(src) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      if (window.loadPyodide) resolve();
      else existing.addEventListener('load', () => resolve(), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Falha ao baixar o runtime Pyodide do CDN.'));
    document.head.appendChild(script);
  });
}

export function isSympyReady() {
  return Boolean(pyodideInstance);
}

function toPythonExpr(asciiExpr) {
  return String(asciiExpr || '')
    .replace(/\^/g, '**')
    .replace(/\bln\s*\(/g, 'log(');
}

/**
 * Inicializa Pyodide e carrega o pacote SymPy reportando progresso (0 a 100).
 */
export async function loadPyodideAndSympy(onProgress) {
  if (pyodideInstance) {
    onProgress?.(100, 'SymPy pronto');
    return pyodideInstance;
  }
  if (loadingPromise) return loadingPromise;

  const notify = (pct, msg, status = 'loading') => {
    emitSympyState({ status, percent: pct, message: msg });
    onProgress?.(pct, msg);
  };

  loadingPromise = (async () => {
    try {
      notify(12, 'Baixando Pyodide...');
      await loadExternalScript(PYODIDE_SCRIPT);

      if (typeof window.loadPyodide !== 'function') {
        throw new Error('Runtime Pyodide indisponível após carregamento.');
      }

      notify(45, 'Inicializando Python WebAssembly...');
      const pyodide = await window.loadPyodide({ indexURL: PYODIDE_BASE });

      notify(72, 'Carregando biblioteca SymPy...');
      await pyodide.loadPackage('sympy');

      pyodideInstance = pyodide;
      notify(100, 'SymPy pronto', 'ready');
      return pyodide;
    } catch (err) {
      loadingPromise = null;
      emitSympyState({ status: 'idle', percent: 0, message: 'Nerdamer ativo' });
      throw err;
    }
  })();

  return loadingPromise;
}

/**
 * Resolve simbolicamente o sistema fx = 0 e fy = 0 com SymPy como método principal,
 * retornando valores exatos (frações/raízes) e decimais, além de alertas de completude.
 */
export async function solveCriticalPointsSympy(asciiExpr, bounds, onProgress) {
  const pyodide = await loadPyodideAndSympy(onProgress);

  pyodide.globals.set('PN_EXPR', toPythonExpr(asciiExpr));
  pyodide.globals.set('PN_XMIN', bounds.xMin);
  pyodide.globals.set('PN_XMAX', bounds.xMax);
  pyodide.globals.set('PN_YMIN', bounds.yMin);
  pyodide.globals.set('PN_YMAX', bounds.yMax);

  const rawJson = await pyodide.runPythonAsync(`
import json
import math
import sympy as sp
from sympy.parsing.sympy_parser import (
    parse_expr,
    standard_transformations,
    implicit_multiplication_application,
    convert_xor,
)

def clean_tex(expr):
    return sp.latex(expr).replace('\\\\log', '\\\\ln')

x, y = sp.symbols('x y', real=True)
local_dict = {
    'x': x, 'y': y, 'e': sp.E, 'pi': sp.pi,
    'sin': sp.sin, 'cos': sp.cos, 'tan': sp.tan,
    'asin': sp.asin, 'acos': sp.acos, 'atan': sp.atan,
    'sinh': sp.sinh, 'cosh': sp.cosh, 'tanh': sp.tanh,
    'sec': sp.sec, 'csc': sp.csc, 'cot': sp.cot,
    'exp': sp.exp, 'log': sp.log, 'ln': sp.log, 'log10': lambda u: sp.log(u, 10),
    'sqrt': sp.sqrt, 'cbrt': sp.cbrt, 'abs': sp.Abs,
}

trans = standard_transformations + (implicit_multiplication_application, convert_xor)
f = parse_expr(PN_EXPR, local_dict=local_dict, transformations=trans)

fx = sp.simplify(sp.diff(f, x))
fy = sp.simplify(sp.diff(f, y))
fxx = sp.simplify(sp.diff(fx, x))
fyy = sp.simplify(sp.diff(fy, y))
fxy = sp.simplify(sp.diff(fx, y))
D = sp.simplify(fxx * fyy - fxy**2)

is_periodic = bool(f.has(sp.sin, sp.cos, sp.tan, sp.sec, sp.csc, sp.cot))
has_domain_or_nondiff = bool(f.has(sp.Abs, sp.log))
if not has_domain_or_nondiff:
    for pw in f.atoms(sp.Pow):
        if pw.exp.is_Rational and not pw.exp.is_Integer and pw.base.has(x, y):
            has_domain_or_nondiff = True
            break
        if pw.exp.is_negative and pw.base.has(x, y):
            has_domain_or_nondiff = True
            break

algebraic_solved = True
sols = []
try:
    sols = sp.solve([fx, fy], (x, y), dict=True)
except Exception:
    algebraic_solved = False
    sols = []

isolated = []
parametric_families = []
has_crootof = False
truncated = len(sols) > 40

for sol in sols[:40]:
    missing_x = x not in sol
    missing_y = y not in sol
    free_syms = set()
    for val in sol.values():
        free_syms |= getattr(val, 'free_symbols', set())
    if missing_x or missing_y or len(free_syms) > 0:
        parts = []
        if x in sol:
            parts.append(f"x = {clean_tex(sol[x])}")
        if y in sol:
            parts.append(f"y = {clean_tex(sol[y])}")
        if missing_x:
            parts.append("x \\in \\mathbb{R}")
        if missing_y:
            parts.append("y \\in \\mathbb{R}")
        parametric_families.append(",\\; ".join(parts))
        continue

    sx = sp.simplify(sol[x])
    sy = sp.simplify(sol[y])
    pt_has_croot = bool(sx.has(sp.CRootOf) or sy.has(sp.CRootOf))
    if pt_has_croot:
        has_crootof = True

    try:
        xv = complex(sp.N(sx, 16))
        yv = complex(sp.N(sy, 16))
    except Exception:
        continue
    if abs(xv.imag) > 1e-7 or abs(yv.imag) > 1e-7:
        continue
    xr, yr = float(xv.real), float(yv.real)
    if not (math.isfinite(xr) and math.isfinite(yr)):
        continue

    try:
        z_sym = sp.simplify(f.subs({x: sx, y: sy}))
        zv = complex(sp.N(z_sym, 16))
        if abs(zv.imag) > 1e-7 or not math.isfinite(zv.real):
            continue

        fxx_sym = sp.simplify(fxx.subs({x: sx, y: sy}))
        fyy_sym = sp.simplify(fyy.subs({x: sx, y: sy}))
        fxy_sym = sp.simplify(fxy.subs({x: sx, y: sy}))
        d_sym = sp.simplify(D.subs({x: sx, y: sy}))

        fxx_v = complex(sp.N(fxx_sym, 16))
        fyy_v = complex(sp.N(fyy_sym, 16))
        fxy_v = complex(sp.N(fxy_sym, 16))
        d_v = complex(sp.N(d_sym, 16))

        if any(abs(v.imag) > 1e-7 or not math.isfinite(v.real) for v in (fxx_v, fyy_v, fxy_v, d_v)):
            continue
    except Exception:
        continue

    d_real = float(d_v.real)
    fxx_real = float(fxx_v.real)
    fyy_real = float(fyy_v.real)
    fxy_real = float(fxy_v.real)

    # Classificação simbólica prioritária para evitar ruído de ponto flutuante
    cp_type = None
    if d_sym.is_zero:
        cp_type = 'inconclusive'
    elif d_sym.is_negative:
        cp_type = 'saddle'
    elif d_sym.is_positive:
        if fxx_sym.is_negative or (fxx_sym.is_zero is False and fxx_real < 0):
            cp_type = 'max'
        elif fxx_sym.is_positive or fxx_real > 0:
            cp_type = 'min'

    if cp_type is None:
        if abs(d_real) <= 1e-7:
            cp_type = 'inconclusive'
        elif d_real < 0:
            cp_type = 'saddle'
        elif fxx_real < 0:
            cp_type = 'max'
        else:
            cp_type = 'min'

    in_bounds = bool(
        PN_XMIN - 1e-4 <= xr <= PN_XMAX + 1e-4 and
        PN_YMIN - 1e-4 <= yr <= PN_YMAX + 1e-4
    )

    isolated.append({
        'x': 0.0 if abs(xr) < 1e-10 else xr,
        'y': 0.0 if abs(yr) < 1e-10 else yr,
        'z': 0.0 if abs(float(zv.real)) < 1e-10 else float(zv.real),
        'fxx': 0.0 if abs(fxx_real) < 1e-10 else fxx_real,
        'fyy': 0.0 if abs(fyy_real) < 1e-10 else fyy_real,
        'fxy': 0.0 if abs(fxy_real) < 1e-10 else fxy_real,
        'D': 0.0 if abs(d_real) < 1e-10 else d_real,
        'type': cp_type,
        'isExact': not pt_has_croot,
        'inBounds': in_bounds,
        'xLatex': clean_tex(sx) if not pt_has_croot else None,
        'yLatex': clean_tex(sy) if not pt_has_croot else None,
        'zLatex': clean_tex(z_sym) if not z_sym.has(sp.CRootOf) else None,
        'fxxLatex': clean_tex(fxx_sym) if not fxx_sym.has(sp.CRootOf) else None,
        'fyyLatex': clean_tex(fyy_sym) if not fyy_sym.has(sp.CRootOf) else None,
        'fxyLatex': clean_tex(fxy_sym) if not fxy_sym.has(sp.CRootOf) else None,
        'dLatex': clean_tex(d_sym) if not d_sym.has(sp.CRootOf) else None,
    })

json.dumps({
    'fLatex': clean_tex(f),
    'fxLatex': clean_tex(fx),
    'fyLatex': clean_tex(fy),
    'fxxLatex': clean_tex(fxx),
    'fyyLatex': clean_tex(fyy),
    'fxyLatex': clean_tex(fxy),
    'dLatex': clean_tex(D),
    'algebraicSolved': algebraic_solved,
    'isPeriodic': is_periodic,
    'hasDomainOrNonDiff': has_domain_or_nondiff,
    'hasCRootOf': has_crootof,
    'truncated': truncated,
    'parametricFamilies': parametric_families,
    'solutions': isolated,
})
  `);

  return JSON.parse(rawJson);
}

/**
 * Resolve simbolicamente o sistema de Multiplicadores de Lagrange:
 * ∇f(x, y) = λ∇g(x, y) com g(x, y) = k, além de detectar pontos onde ∇g = 0.
 */
export async function solveLagrangeSympy(fAscii, gAscii, kAscii, bounds, onProgress) {
  const pyodide = await loadPyodideAndSympy(onProgress);

  pyodide.globals.set('PN_F_EXPR', toPythonExpr(fAscii));
  pyodide.globals.set('PN_G_EXPR', toPythonExpr(gAscii));
  pyodide.globals.set('PN_K_EXPR', toPythonExpr(kAscii));
  pyodide.globals.set('PN_XMIN', bounds.xMin);
  pyodide.globals.set('PN_XMAX', bounds.xMax);
  pyodide.globals.set('PN_YMIN', bounds.yMin);
  pyodide.globals.set('PN_YMAX', bounds.yMax);

  const rawJson = await pyodide.runPythonAsync(`
import json
import math
import sympy as sp
from sympy.parsing.sympy_parser import (
    parse_expr,
    standard_transformations,
    implicit_multiplication_application,
    convert_xor,
)

def clean_tex(expr):
    return sp.latex(expr).replace('\\\\log', '\\\\ln')

x, y, lam = sp.symbols('x y lam', real=True)
local_dict = {
    'x': x, 'y': y, 'lam': lam, 'e': sp.E, 'pi': sp.pi,
    'sin': sp.sin, 'cos': sp.cos, 'tan': sp.tan,
    'asin': sp.asin, 'acos': sp.acos, 'atan': sp.atan,
    'sinh': sp.sinh, 'cosh': sp.cosh, 'tanh': sp.tanh,
    'sec': sp.sec, 'csc': sp.csc, 'cot': sp.cot,
    'exp': sp.exp, 'log': sp.log, 'ln': sp.log, 'log10': lambda u: sp.log(u, 10),
    'sqrt': sp.sqrt, 'cbrt': sp.cbrt, 'abs': sp.Abs,
}

trans = standard_transformations + (implicit_multiplication_application, convert_xor)
f = parse_expr(PN_F_EXPR, local_dict=local_dict, transformations=trans)
g = parse_expr(PN_G_EXPR, local_dict=local_dict, transformations=trans)
k = parse_expr(PN_K_EXPR, local_dict=local_dict, transformations=trans)

fx = sp.simplify(sp.diff(f, x))
fy = sp.simplify(sp.diff(f, y))
gx = sp.simplify(sp.diff(g, x))
gy = sp.simplify(sp.diff(g, y))
eq1 = sp.simplify(fx - lam * gx)
eq2 = sp.simplify(fy - lam * gy)
eq3 = sp.simplify(g - k)

is_periodic = bool(f.has(sp.sin, sp.cos, sp.tan) or g.has(sp.sin, sp.cos, sp.tan))

algebraic_solved = True
sols = []
try:
    sols = sp.solve([eq1, eq2, eq3], (x, y, lam), dict=True)
except Exception:
    algebraic_solved = False
    sols = []

isolated = []
parametric_families = []
has_crootof = False
truncated = len(sols) > 35

for sol in sols[:35]:
    if x not in sol or y not in sol or lam not in sol:
        parts = []
        if x in sol: parts.append(f"x = {clean_tex(sol[x])}")
        if y in sol: parts.append(f"y = {clean_tex(sol[y])}")
        if lam in sol: parts.append(f"\\\\lambda = {clean_tex(sol[lam])}")
        if parts:
            parametric_families.append(",\\; ".join(parts))
        continue

    free_syms = (
        getattr(sol[x], 'free_symbols', set()) |
        getattr(sol[y], 'free_symbols', set()) |
        getattr(sol[lam], 'free_symbols', set())
    )
    if len(free_syms) > 0:
        parametric_families.append(
            f"x = {clean_tex(sol[x])},\\; y = {clean_tex(sol[y])},\\; \\lambda = {clean_tex(sol[lam])}"
        )
        continue

    sx = sp.simplify(sol[x])
    sy = sp.simplify(sol[y])
    sl = sp.simplify(sol[lam])
    pt_croot = bool(sx.has(sp.CRootOf) or sy.has(sp.CRootOf) or sl.has(sp.CRootOf))
    if pt_croot:
        has_crootof = True

    try:
        xv = complex(sp.N(sx, 16))
        yv = complex(sp.N(sy, 16))
        lv = complex(sp.N(sl, 16))
    except Exception:
        continue
    if abs(xv.imag) > 1e-7 or abs(yv.imag) > 1e-7 or abs(lv.imag) > 1e-7:
        continue
    xr, yr, lr = float(xv.real), float(yv.real), float(lv.real)
    if not (math.isfinite(xr) and math.isfinite(yr) and math.isfinite(lr)):
        continue

    try:
        z_sym = sp.simplify(f.subs({x: sx, y: sy}))
        zv = complex(sp.N(z_sym, 16))
        if abs(zv.imag) > 1e-7 or not math.isfinite(zv.real):
            continue
        fx_v = float(sp.re(sp.N(fx.subs({x: sx, y: sy}), 16)))
        fy_v = float(sp.re(sp.N(fy.subs({x: sx, y: sy}), 16)))
        gx_v = float(sp.re(sp.N(gx.subs({x: sx, y: sy}), 16)))
        gy_v = float(sp.re(sp.N(gy.subs({x: sx, y: sy}), 16)))
    except Exception:
        continue

    in_bounds = bool(
        PN_XMIN - 1e-4 <= xr <= PN_XMAX + 1e-4 and
        PN_YMIN - 1e-4 <= yr <= PN_YMAX + 1e-4
    )

    isolated.append({
        'x': 0.0 if abs(xr) < 1e-10 else xr,
        'y': 0.0 if abs(yr) < 1e-10 else yr,
        'lam': 0.0 if abs(lr) < 1e-10 else lr,
        'z': 0.0 if abs(float(zv.real)) < 1e-10 else float(zv.real),
        'fxVal': fx_v,
        'fyVal': fy_v,
        'gxVal': gx_v,
        'gyVal': gy_v,
        'isExact': not pt_croot,
        'inBounds': in_bounds,
        'xLatex': clean_tex(sx) if not pt_croot else None,
        'yLatex': clean_tex(sy) if not pt_croot else None,
        'lamLatex': clean_tex(sl) if not pt_croot else None,
        'zLatex': clean_tex(z_sym) if not z_sym.has(sp.CRootOf) else None,
    })

# Verifica pontos degenerados da restrição onde ∇g = (0, 0) e g(x, y) = k
degenerate_points = []
try:
    deg_sols = sp.solve([gx, gy, eq3], (x, y), dict=True)
    for dsol in deg_sols[:10]:
        if x not in dsol or y not in dsol:
            continue
        if getattr(dsol[x], 'free_symbols', set()) or getattr(dsol[y], 'free_symbols', set()):
            continue
        dxv = complex(sp.N(dsol[x], 16))
        dyv = complex(sp.N(dsol[y], 16))
        if abs(dxv.imag) > 1e-7 or abs(dyv.imag) > 1e-7:
            continue
        dzv = complex(sp.N(f.subs({x: dsol[x], y: dsol[y]}), 16))
        if abs(dzv.imag) > 1e-7 or not math.isfinite(dzv.real):
            continue
        degenerate_points.append({
            'x': float(dxv.real),
            'y': float(dyv.real),
            'z': float(dzv.real),
            'xLatex': clean_tex(dsol[x]),
            'yLatex': clean_tex(dsol[y]),
            'zLatex': clean_tex(sp.simplify(f.subs({x: dsol[x], y: dsol[y]}))),
        })
except Exception:
    degenerate_points = []

json.dumps({
    'fLatex': clean_tex(f),
    'gLatex': clean_tex(g),
    'kLatex': clean_tex(k),
    'fxLatex': clean_tex(fx),
    'fyLatex': clean_tex(fy),
    'gxLatex': clean_tex(gx),
    'gyLatex': clean_tex(gy),
    'algebraicSolved': algebraic_solved,
    'isPeriodic': is_periodic,
    'hasCRootOf': has_crootof,
    'truncated': truncated,
    'parametricFamilies': parametric_families,
    'degeneratePoints': degenerate_points,
    'solutions': isolated,
})
  `);

  return JSON.parse(rawJson);
}
