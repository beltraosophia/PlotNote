/**
 * Localização e classificação de pontos críticos de f(x, y) no domínio retangular
 * via Newton-Raphson 2D amortecido com fallback regularizado Levenberg-Marquardt
 * e aplicação do Teste da Hessiana (D = fxx*fyy - fxy^2).
 */

const CLASSIFICATION_META = {
  max: 'Máximo local',
  min: 'Mínimo local',
  saddle: 'Ponto de sela',
  inconclusive: 'Teste inconclusivo',
};

function snapZero(val) {
  return Math.abs(val) < 1e-7 ? 0 : val;
}

/**
 * Classifica um ponto crítico pelo Teste da Hessiana.
 */
export function classifyCriticalPoint(fxxVal, fyyVal, fxyVal) {
  const D = fxxVal * fyyVal - fxyVal * fxyVal;
  let type = 'inconclusive';

  if (Math.abs(D) <= 1e-5) {
    type = 'inconclusive';
  } else if (D < 0) {
    type = 'saddle';
  } else if (fxxVal < 0) {
    type = 'max';
  } else {
    type = 'min';
  }

  return {
    type,
    label: CLASSIFICATION_META[type],
    D: snapZero(D),
  };
}

/**
 * Refina uma semente (x0, y0) em busca de raiz de fx = 0 e fy = 0.
 */
function solveFromSeed(x0, y0, fns) {
  let x = x0;
  let y = y0;

  for (let iter = 0; iter < 60; iter++) {
    const gx = fns.fx(x, y);
    const gy = fns.fy(x, y);
    if (!Number.isFinite(gx) || !Number.isFinite(gy)) return null;

    const norm = Math.hypot(gx, gy);
    if (norm < 1e-10) break;

    const hxx = fns.fxx(x, y);
    const hyy = fns.fyy(x, y);
    const hxy = fns.fxy(x, y);
    if (!Number.isFinite(hxx) || !Number.isFinite(hyy) || !Number.isFinite(hxy)) return null;

    const det = hxx * hyy - hxy * hxy;
    let dx = 0;
    let dy = 0;

    if (Math.abs(det) > 1e-14) {
      dx = -(hyy * gx - hxy * gy) / det;
      dy = -(-hxy * gx + hxx * gy) / det;
    } else {
      // Passo regularizado Levenberg-Marquardt para casos degenerados (D ≈ 0)
      const jx = hxx * gx + hxy * gy;
      const jy = hxy * gx + hyy * gy;
      const a11 = hxx * hxx + hxy * hxy + 1e-6;
      const a12 = hxx * hxy + hxy * hyy;
      const a22 = hxy * hxy + hyy * hyy + 1e-6;
      const lmDet = a11 * a22 - a12 * a12;
      if (Math.abs(lmDet) < 1e-18) return null;
      dx = -(a22 * jx - a12 * jy) / lmDet;
      dy = -(-a12 * jx + a11 * jy) / lmDet;
    }

    const stepSize = Math.hypot(dx, dy);
    if (stepSize > 2.5) {
      const scale = 2.5 / stepSize;
      dx *= scale;
      dy *= scale;
    }

    // Backtracking line search reduzindo Φ = 0.5*(gx² + gy²)
    const phi0 = gx * gx + gy * gy;
    let alpha = 1;
    let accepted = false;
    while (alpha >= 1 / 64) {
      const nx = x + alpha * dx;
      const ny = y + alpha * dy;
      const ngx = fns.fx(nx, ny);
      const ngy = fns.fy(nx, ny);
      if (Number.isFinite(ngx) && Number.isFinite(ngy) && (ngx * ngx + ngy * ngy) < phi0) {
        x = nx;
        y = ny;
        accepted = true;
        break;
      }
      alpha *= 0.5;
    }

    if (!accepted) {
      // Pequeno passo na direção de descida de Φ para atravessar platôs
      const gradPhiX = hxx * gx + hxy * gy;
      const gradPhiY = hxy * gx + hyy * gy;
      const gNorm = Math.hypot(gradPhiX, gradPhiY);
      if (gNorm < 1e-14) break;
      x -= 0.05 * (gradPhiX / gNorm);
      y -= 0.05 * (gradPhiY / gNorm);
    }
  }

  const finalGx = fns.fx(x, y);
  const finalGy = fns.fy(x, y);
  if (!Number.isFinite(finalGx) || !Number.isFinite(finalGy)) return null;
  const finalNorm = Math.hypot(finalGx, finalGy);
  if (finalNorm > 1e-5) return null;

  return { x: snapZero(x), y: snapZero(y), gradNorm: finalNorm };
}

/**
 * Encontra e classifica os pontos críticos reais dentro da janela `[xMin, xMax] × [yMin, yMax]`.
 */
export function findCriticalPoints(analysis, bounds) {
  if (!analysis || !analysis.ok) return [];

  const { xMin, xMax, yMin, yMax } = bounds;
  const fns = {
    f: analysis.fFn,
    fx: analysis.fx.fn,
    fy: analysis.fy.fn,
    fxx: analysis.fxx.fn,
    fyy: analysis.fyy.fn,
    fxy: analysis.fxy.fn,
  };

  const seeds = [];
  const gridN = 13;
  for (let i = 0; i < gridN; i++) {
    const x = xMin + ((xMax - xMin) * i) / (gridN - 1);
    for (let j = 0; j < gridN; j++) {
      const y = yMin + ((yMax - yMin) * j) / (gridN - 1);
      seeds.push([x, y]);
    }
  }

  // Sementes prioritárias: centro da janela e origem
  seeds.unshift([(xMin + xMax) / 2, (yMin + yMax) / 2]);
  if (0 >= xMin && 0 <= xMax && 0 >= yMin && 0 <= yMax) {
    seeds.unshift([0, 0]);
  }

  const found = [];
  const margin = 1e-4;
  const dedupDist = Math.max(5e-3, Math.min(xMax - xMin, yMax - yMin) * 0.004);

  for (const [sx, sy] of seeds) {
    const sol = solveFromSeed(sx, sy, fns);
    if (!sol) continue;

    if (
      sol.x < xMin - margin || sol.x > xMax + margin ||
      sol.y < yMin - margin || sol.y > yMax + margin
    ) {
      continue;
    }

    const z = fns.f(sol.x, sol.y);
    if (!Number.isFinite(z)) continue;

    const dupIdx = found.findIndex((p) => Math.hypot(p.x - sol.x, p.y - sol.y) < dedupDist);
    if (dupIdx !== -1) {
      if (sol.gradNorm >= found[dupIdx].gradNorm) continue;
    }

    const fxxVal = fns.fxx(sol.x, sol.y);
    const fyyVal = fns.fyy(sol.x, sol.y);
    const fxyVal = fns.fxy(sol.x, sol.y);
    if (!Number.isFinite(fxxVal) || !Number.isFinite(fyyVal) || !Number.isFinite(fxyVal)) continue;

    const cls = classifyCriticalPoint(fxxVal, fyyVal, fxyVal);
    const item = {
      id: `cp-${found.length + 1}`,
      x: sol.x,
      y: sol.y,
      z: snapZero(z),
      fx: snapZero(fns.fx(sol.x, sol.y)),
      fy: snapZero(fns.fy(sol.x, sol.y)),
      fxx: snapZero(fxxVal),
      fyy: snapZero(fyyVal),
      fxy: snapZero(fxyVal),
      D: cls.D,
      type: cls.type,
      label: cls.label,
      gradNorm: sol.gradNorm,
    };

    if (dupIdx !== -1) {
      found[dupIdx] = item;
    } else {
      found.push(item);
    }

    if (found.length >= 40) break;
  }

  // Ordenação estável da esquerda para direita, de baixo para cima
  found.sort((a, b) => (Math.abs(a.x - b.x) > 1e-3 ? a.x - b.x : a.y - b.y));
  found.forEach((p, idx) => { p.id = `cp-${idx + 1}`; });

  return found;
}
