/**
 * Solucionador de Multiplicadores de Lagrange (∇f = λ∇g com g(x, y) = k):
 * utiliza SymPy como método principal para soluções exatas e recorre ao solver
 * numérico 3×3 apenas quando não há forma algébrica fechada, além de extrair a
 * curva de restrição via Marching Squares para visualização 2D e 3D.
 */

import { validateAndCompile } from './exprEvaluator.js';
import { latexToAscii } from './latexParser.js';
import { analyzeFunction } from './nerdamerEngine.js';
import { isSympyReady, solveLagrangeSympy } from './pyodideEngine.js';

/**
 * Valida a entrada de restrição `g(x, y) = k`, aceitando também equação completa no campo `g`.
 */
export function parseConstraintInput(rawG, rawK) {
  let gStr = String(rawG || '').trim();
  let kStr = String(rawK ?? '').trim();

  if (gStr.includes('=')) {
    const parts = gStr.split('=');
    if (parts.length !== 2) {
      return { ok: false, error: 'Informe apenas uma igualdade na restrição g(x, y) = k.' };
    }
    gStr = parts[0].trim();
    if (!kStr) kStr = parts[1].trim();
  }

  const gAscii = latexToAscii(gStr);
  const kAscii = latexToAscii(kStr === '' ? '0' : kStr);

  const gComp = validateAndCompile(gAscii);
  if (!gComp.ok) {
    return { ok: false, error: `Restrição g(x, y) inválida: ${gComp.error}` };
  }
  if (gComp.variables.length === 0) {
    return { ok: false, error: 'A restrição g(x, y) deve depender de x e/ou y.' };
  }

  const kComp = validateAndCompile(kAscii);
  if (!kComp.ok) {
    return { ok: false, error: `Constante k inválida: ${kComp.error}` };
  }
  if (kComp.variables.length > 0) {
    return { ok: false, error: 'O lado direito k deve ser uma constante numérica (sem x ou y).' };
  }

  const kVal = kComp.fn(0, 0);
  if (!Number.isFinite(kVal)) {
    return { ok: false, error: 'O valor da constante k não é finito.' };
  }

  return {
    ok: true,
    gAscii,
    kAscii,
    kVal,
    gComp,
  };
}

/**
 * Extrai segmentos da curva implícita h(x, y) = g(x, y) - k = 0 via Marching Squares.
 */
export function extractConstraintCurve(hFn, bounds, gridN = 76) {
  const { xMin, xMax, yMin, yMax } = bounds;
  const xs = [];
  const ys = [];
  for (let i = 0; i < gridN; i++) {
    xs.push(xMin + ((xMax - xMin) * i) / (gridN - 1));
    ys.push(yMin + ((yMax - yMin) * i) / (gridN - 1));
  }

  const vals = Array.from({ length: gridN }, (_, j) =>
    Array.from({ length: gridN }, (__, i) => hFn(xs[i], ys[j]))
  );

  const segX = [];
  const segY = [];
  const samplePoints = [];

  const interp = (a, b, va, vb) => {
    const denom = vb - va;
    if (Math.abs(denom) < 1e-12) return (a + b) * 0.5;
    const t = Math.max(0, Math.min(1, -va / denom));
    return a + t * (b - a);
  };

  for (let j = 0; j < gridN - 1; j++) {
    const y0 = ys[j];
    const y1 = ys[j + 1];
    for (let i = 0; i < gridN - 1; i++) {
      const x0 = xs[i];
      const x1 = xs[i + 1];

      const v0 = vals[j][i];     // inferior esquerdo
      const v1 = vals[j][i + 1]; // inferior direito
      const v2 = vals[j + 1][i + 1]; // superior direito
      const v3 = vals[j + 1][i]; // superior esquerdo

      if (![v0, v1, v2, v3].every(Number.isFinite)) continue;

      let idx = 0;
      if (v0 >= 0) idx |= 1;
      if (v1 >= 0) idx |= 2;
      if (v2 >= 0) idx |= 4;
      if (v3 >= 0) idx |= 8;

      if (idx === 0 || idx === 15) continue;

      const e0 = [interp(x0, x1, v0, v1), y0]; // base
      const e1 = [x1, interp(y0, y1, v1, v2)]; // direita
      const e2 = [interp(x0, x1, v3, v2), y1]; // topo
      const e3 = [x0, interp(y0, y1, v0, v3)]; // esquerda

      const pairs = [];
      switch (idx) {
        case 1: case 14: pairs.push([e3, e0]); break;
        case 2: case 13: pairs.push([e0, e1]); break;
        case 3: case 12: pairs.push([e3, e1]); break;
        case 4: case 11: pairs.push([e1, e2]); break;
        case 5: {
          const center = (v0 + v1 + v2 + v3) * 0.25;
          if (center >= 0) pairs.push([e3, e2], [e0, e1]);
          else pairs.push([e3, e0], [e1, e2]);
          break;
        }
        case 6: case 9: pairs.push([e0, e2]); break;
        case 7: case 8: pairs.push([e3, e2]); break;
        case 10: {
          const center = (v0 + v1 + v2 + v3) * 0.25;
          if (center >= 0) pairs.push([e3, e0], [e1, e2]);
          else pairs.push([e3, e2], [e0, e1]);
          break;
        }
        default: break;
      }

      for (const [pA, pB] of pairs) {
        segX.push(pA[0], pB[0], null);
        segY.push(pA[1], pB[1], null);
        samplePoints.push([(pA[0] + pB[0]) * 0.5, (pA[1] + pB[1]) * 0.5]);
      }
    }
  }

  return { segX, segY, samplePoints };
}

function solve3x3(A, b) {
  const M = [
    [A[0][0], A[0][1], A[0][2], b[0]],
    [A[1][0], A[1][1], A[1][2], b[1]],
    [A[2][0], A[2][1], A[2][2], b[2]],
  ];

  for (let col = 0; col < 3; col++) {
    let pivot = col;
    for (let r = col + 1; r < 3; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    }
    if (Math.abs(M[pivot][col]) < 1e-12) return null;
    if (pivot !== col) [M[col], M[pivot]] = [M[pivot], M[col]];

    const div = M[col][col];
    for (let c = col; c < 4; c++) M[col][c] /= div;

    for (let r = 0; r < 3; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let c = col; c < 4; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  return [M[0][3], M[1][3], M[2][3]];
}

/**
 * Resolve numericamente o sistema 3×3 de Lagrange a partir de sementes sobre g(x, y) = k.
 */
export function solveLagrangeNumerical(fAnalysis, gAnalysis, kVal, bounds) {
  const hFn = (x, y) => gAnalysis.fFn(x, y) - kVal;
  const curve = extractConstraintCurve(hFn, bounds, 54);
  const rawSeeds = curve.samplePoints;

  if (!rawSeeds.length) return [];

  // Amostra até 64 sementes bem distribuídas ao longo da curva da restrição
  const step = Math.max(1, Math.floor(rawSeeds.length / 64));
  const seeds = [];
  for (let i = 0; i < rawSeeds.length; i += step) seeds.push(rawSeeds[i]);

  const found = [];
  const margin = 1e-3;
  const snap = (v) => (Math.abs(v) < 1e-7 ? 0 : v);

  for (const [sx, sy] of seeds) {
    const gx0 = gAnalysis.fx.fn(sx, sy);
    const gy0 = gAnalysis.fy.fn(sx, sy);
    const fx0 = fAnalysis.fx.fn(sx, sy);
    const fy0 = fAnalysis.fy.fn(sx, sy);
    const gNorm2 = gx0 * gx0 + gy0 * gy0;
    let x = sx;
    let y = sy;
    let lam = gNorm2 > 1e-10 ? (fx0 * gx0 + fy0 * gy0) / gNorm2 : 0;

    for (let iter = 0; iter < 42; iter++) {
      const fx = fAnalysis.fx.fn(x, y);
      const fy = fAnalysis.fy.fn(x, y);
      const gx = gAnalysis.fx.fn(x, y);
      const gy = gAnalysis.fy.fn(x, y);
      const h = hFn(x, y);
      if (![fx, fy, gx, gy, h].every(Number.isFinite)) break;

      const F = [fx - lam * gx, fy - lam * gy, h];
      const norm = Math.hypot(F[0], F[1], F[2]);
      if (norm < 1e-9) break;

      const j00 = fAnalysis.fxx.fn(x, y) - lam * gAnalysis.fxx.fn(x, y);
      const j01 = fAnalysis.fxy.fn(x, y) - lam * gAnalysis.fxy.fn(x, y);
      const j11 = fAnalysis.fyy.fn(x, y) - lam * gAnalysis.fyy.fn(x, y);

      if (![j00, j01, j11].every(Number.isFinite)) break;

      const J = [
        [j00, j01, -gx],
        [j01, j11, -gy],
        [gx, gy, 0],
      ];

      const delta = solve3x3(J, [-F[0], -F[1], -F[2]]);
      if (!delta) break;

      const dNorm = Math.hypot(delta[0], delta[1], delta[2]);
      const scale = dNorm > 2 ? 2 / dNorm : 1;
      let alpha = 1;
      let accepted = false;
      while (alpha >= 1 / 32) {
        const nx = x + alpha * scale * delta[0];
        const ny = y + alpha * scale * delta[1];
        const nl = lam + alpha * scale * delta[2];
        const nF0 = fAnalysis.fx.fn(nx, ny) - nl * gAnalysis.fx.fn(nx, ny);
        const nF1 = fAnalysis.fy.fn(nx, ny) - nl * gAnalysis.fy.fn(nx, ny);
        const nF2 = hFn(nx, ny);
        if ([nF0, nF1, nF2].every(Number.isFinite) && Math.hypot(nF0, nF1, nF2) < norm) {
          x = nx;
          y = ny;
          lam = nl;
          accepted = true;
          break;
        }
        alpha *= 0.5;
      }
      if (!accepted) break;
    }

    if (
      x < bounds.xMin - margin || x > bounds.xMax + margin ||
      y < bounds.yMin - margin || y > bounds.yMax + margin
    ) {
      continue;
    }

    const fxVal = fAnalysis.fx.fn(x, y);
    const fyVal = fAnalysis.fy.fn(x, y);
    const gxVal = gAnalysis.fx.fn(x, y);
    const gyVal = gAnalysis.fy.fn(x, y);
    const hVal = hFn(x, y);
    const zVal = fAnalysis.fFn(x, y);

    if (![fxVal, fyVal, gxVal, gyVal, hVal, zVal].every(Number.isFinite)) continue;
    const res = Math.hypot(fxVal - lam * gxVal, fyVal - lam * gyVal, hVal);
    if (res > 1e-4) continue;

    const dup = found.some((p) => Math.hypot(p.x - x, p.y - y) < 1e-2);
    if (dup) continue;

    found.push({
      x: snap(x),
      y: snap(y),
      lam: snap(lam),
      z: snap(zVal),
      fxVal: snap(fxVal),
      fyVal: snap(fyVal),
      gxVal: snap(gxVal),
      gyVal: snap(gyVal),
      isExact: false,
      inBounds: true,
      source: 'numerical',
    });

    if (found.length >= 30) break;
  }

  return found;
}

function classifyLagrangeExtremes(solutions) {
  if (!solutions.length) return [];
  const zVals = solutions.map((s) => s.z);
  const maxZ = Math.max(...zVals);
  const minZ = Math.min(...zVals);
  const allEqual = Math.abs(maxZ - minZ) < 1e-7;

  return solutions.map((s, idx) => {
    let role = 'stationary';
    let roleLabel = 'Ponto crítico restrito';
    if (!allEqual) {
      if (Math.abs(s.z - maxZ) <= 1e-6) {
        role = 'max';
        roleLabel = 'Maior valor encontrado';
      } else if (Math.abs(s.z - minZ) <= 1e-6) {
        role = 'min';
        roleLabel = 'Menor valor encontrado';
      }
    }
    return {
      ...s,
      id: `lag-${idx + 1}`,
      role,
      roleLabel,
    };
  });
}

/**
 * Resolve Multiplicadores de Lagrange com SymPy como método principal e fallback numérico.
 */
export async function solveLagrangeHybrid(
  fAscii,
  rawG,
  rawK,
  bounds,
  { onProgress, loadSympy = true } = {}
) {
  const fAnalysis = analyzeFunction(fAscii);
  if (!fAnalysis.ok) return { ok: false, error: `Função f(x, y): ${fAnalysis.error}` };

  const cParsed = parseConstraintInput(rawG, rawK);
  if (!cParsed.ok) return cParsed;

  const gAnalysis = analyzeFunction(cParsed.gAscii);
  if (!gAnalysis.ok) return { ok: false, error: `Restrição g(x, y): ${gAnalysis.error}` };

  const hFn = (x, y) => gAnalysis.fFn(x, y) - cParsed.kVal;
  const curve = extractConstraintCurve(hFn, bounds, 76);

  const canUseSympy = loadSympy || isSympyReady();
  let sympyRes = null;
  let sympyFailed = false;

  if (canUseSympy) {
    try {
      sympyRes = await solveLagrangeSympy(
        fAscii,
        cParsed.gAscii,
        cParsed.kAscii,
        bounds,
        onProgress
      );
    } catch {
      sympyFailed = true;
    }
  }

  const warnings = [];
  let method = 'sympy';
  let isApproximate = false;
  let mayBeIncomplete = false;
  let parametricFamilies = [];
  let degeneratePoints = [];
  let rawSolutions = [];

  if (sympyRes && sympyRes.algebraicSolved) {
    parametricFamilies = sympyRes.parametricFamilies || [];
    degeneratePoints = sympyRes.degeneratePoints || [];
    rawSolutions = (sympyRes.solutions || []).map((s) => ({
      ...s,
      source: s.isExact ? 'sympy' : 'sympy-numeric',
    }));

    if (sympyRes.hasCRootOf) {
      isApproximate = true;
      mayBeIncomplete = true;
      warnings.push('Algumas soluções envolvem raízes polinomiais sem forma fechada por radicais; valores exibidos como aproximação.');
    }

    if (sympyRes.isPeriodic) {
      mayBeIncomplete = true;
      warnings.push('O problema contém funções periódicas; soluções adicionais podem existir fora do ramo principal.');
    }

    if (parametricFamilies.length > 0) {
      mayBeIncomplete = true;
      warnings.push('O sistema de Lagrange apresenta uma família paramétrica infinita de soluções.');
    }

    if (degeneratePoints.length > 0) {
      mayBeIncomplete = true;
      warnings.push('Foram encontrados pontos sobre g(x, y) = k com ∇g = (0, 0), onde a condição de Lagrange não se aplica.');
    }

    if (sympyRes.truncated) {
      mayBeIncomplete = true;
      warnings.push('O sistema retornou mais de 35 soluções e a exibição foi limitada.');
    }

    if (rawSolutions.length === 0 && parametricFamilies.length === 0 && curve.samplePoints.length > 0) {
      const numPts = solveLagrangeNumerical(fAnalysis, gAnalysis, cParsed.kVal, bounds);
      if (numPts.length > 0) {
        method = 'numerical';
        isApproximate = true;
        mayBeIncomplete = true;
        rawSolutions = numPts;
        warnings.push('Sem solução algébrica fechada no SymPy; soluções estimadas numericamente ao longo da curva na janela atual.');
      }
    }
  } else {
    method = 'numerical';
    isApproximate = true;
    mayBeIncomplete = true;
    rawSolutions = solveLagrangeNumerical(fAnalysis, gAnalysis, cParsed.kVal, bounds);
    warnings.push(
      sympyFailed
        ? 'SymPy indisponível no momento; soluções calculadas por aproximação numérica na janela atual (a busca pode estar incompleta).'
        : 'Sistema sem solução algébrica fechada; soluções aproximadas numericamente na janela atual (a busca pode estar incompleta).'
    );
  }

  if (curve.samplePoints.length === 0) {
    warnings.push('A curva g(x, y) = k não intersecta a janela [xMin, xMax] × [yMin, yMax] atual. Amplie o domínio para visualizá-la.');
  }

  const solutions = classifyLagrangeExtremes(rawSolutions);
  const outsideBoundsCount = solutions.filter((s) => s.inBounds === false).length;

  return {
    ok: true,
    fAnalysis,
    gAnalysis,
    gAscii: cParsed.gAscii,
    kAscii: cParsed.kAscii,
    kVal: cParsed.kVal,
    hFn,
    curve,
    method,
    isApproximate,
    mayBeIncomplete,
    warnings,
    parametricFamilies,
    degeneratePoints,
    solutions,
    outsideBoundsCount,
    sympyLatex: sympyRes
      ? {
          fLatex: sympyRes.fLatex,
          gLatex: sympyRes.gLatex,
          kLatex: sympyRes.kLatex,
          fxLatex: sympyRes.fxLatex,
          fyLatex: sympyRes.fyLatex,
          gxLatex: sympyRes.gxLatex,
          gyLatex: sympyRes.gyLatex,
        }
      : null,
  };
}
