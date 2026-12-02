/**
 * Analisador híbrido de pontos críticos de f(x, y):
 * utiliza SymPy como método principal para obter raízes exatas (frações e raízes)
 * junto do valor decimal e recorre ao método numérico apenas quando não houver
 * solução algébrica fechada, sinalizando resultados aproximados ou possivelmente incompletos.
 */

import { analyzeFunction } from './nerdamerEngine.js';
import { classifyCriticalPoint, findCriticalPoints } from './criticalFinder.js';
import { isSympyReady, solveCriticalPointsSympy } from './pyodideEngine.js';

const LABEL_MAP = {
  max: 'Máximo local',
  min: 'Mínimo local',
  saddle: 'Ponto de sela',
  inconclusive: 'Teste inconclusivo',
};

function fmtDecimal(val, digits = 4) {
  if (!Number.isFinite(val)) return '—';
  const clean = Math.abs(val) < 1e-9 ? 0 : val;
  return Number(clean.toFixed(digits)).toString();
}

/**
 * Formata um valor exibindo expressão exata em LaTeX e decimal equivalente quando distintos.
 */
export function formatExactDecimal(exactLatex, numVal, digits = 4) {
  const dec = fmtDecimal(numVal, digits);
  if (!exactLatex) {
    return {
      exactLatex: null,
      decimalText: dec,
      displayLatex: dec,
      showBoth: false,
    };
  }

  const trimmed = String(exactLatex).trim();
  // Se o LaTeX exato já for um número decimal simples igual ao valor formatado, evita redundância
  const normalizedNum = trimmed.replace(/^\+/, '');
  const numericEquiv = /^-?\d+(?:\.\d+)?$/.test(normalizedNum)
    ? Math.abs(Number(normalizedNum) - Number(dec)) < 1e-9
    : false;

  if (numericEquiv) {
    return {
      exactLatex: trimmed,
      decimalText: dec,
      displayLatex: trimmed,
      showBoth: false,
    };
  }

  return {
    exactLatex: trimmed,
    decimalText: dec,
    displayLatex: `${trimmed} \\;(\\approx ${dec})`,
    showBoth: true,
  };
}

/**
 * Executa análise completa de pontos críticos com SymPy prioritário e fallback numérico.
 */
export async function analyzeCriticalPointsHybrid(
  asciiExpr,
  bounds,
  { onProgress, loadSympy = true } = {}
) {
  const analysis = analyzeFunction(asciiExpr);
  if (!analysis.ok) return analysis;

  const canUseSympy = loadSympy || isSympyReady();
  let sympyRes = null;
  let sympyFailed = false;

  if (canUseSympy) {
    try {
      sympyRes = await solveCriticalPointsSympy(asciiExpr, bounds, onProgress);
    } catch {
      sympyFailed = true;
    }
  }

  const warnings = [];
  let method = 'sympy';
  let isApproximate = false;
  let mayBeIncomplete = false;
  let parametricFamilies = [];
  let points = [];

  if (sympyRes && sympyRes.algebraicSolved) {
    parametricFamilies = sympyRes.parametricFamilies || [];
    const sympyPoints = (sympyRes.solutions || []).map((sol, idx) => ({
      id: `cp-${idx + 1}`,
      x: sol.x,
      y: sol.y,
      z: sol.z,
      fxx: sol.fxx,
      fyy: sol.fyy,
      fxy: sol.fxy,
      D: sol.D,
      type: sol.type,
      label: LABEL_MAP[sol.type] || 'Teste inconclusivo',
      isExact: Boolean(sol.isExact),
      inBounds: Boolean(sol.inBounds),
      source: sol.isExact ? 'sympy' : 'sympy-numeric',
      xLatex: sol.xLatex,
      yLatex: sol.yLatex,
      zLatex: sol.zLatex,
      fxxLatex: sol.fxxLatex,
      fyyLatex: sol.fyyLatex,
      fxyLatex: sol.fxyLatex,
      dLatex: sol.dLatex,
    }));

    points = sympyPoints;

    if (sympyRes.hasCRootOf) {
      isApproximate = true;
      mayBeIncomplete = true;
      warnings.push('Parte das raízes algébricas não possui forma fechada por radicais; valores exibidos como aproximação numérica.');
    }

    if (sympyRes.isPeriodic) {
      mayBeIncomplete = true;
      warnings.push('Função periódica: existem infinitos pontos críticos fora do ramo principal; os pontos extras visíveis na janela foram completados numericamente.');
      const numPts = findCriticalPoints(analysis, bounds);
      for (const np of numPts) {
        const already = points.some((sp) => Math.hypot(sp.x - np.x, sp.y - np.y) < 1e-2);
        if (!already) {
          points.push({
            ...np,
            id: `cp-${points.length + 1}`,
            isExact: false,
            inBounds: true,
            source: 'numerical',
          });
        }
      }
    }

    if (parametricFamilies.length > 0) {
      mayBeIncomplete = true;
      warnings.push('O sistema fx = 0 e fy = 0 admite uma curva ou família infinita de pontos críticos.');
    }

    if (sympyRes.hasDomainOrNonDiff) {
      mayBeIncomplete = true;
      warnings.push('A expressão envolve raízes, logaritmos, módulos ou denominadores; verifique também pontos de não diferenciabilidade e fronteiras de domínio.');
    }

    if (sympyRes.truncated) {
      mayBeIncomplete = true;
      warnings.push('O sistema retornou mais de 40 soluções e a exibição foi limitada.');
    }

    // Caso o SymPy retorne vazio sem famílias paramétricas, verifica se o método numérico encontra raízes na janela
    if (points.length === 0 && parametricFamilies.length === 0) {
      const numPts = findCriticalPoints(analysis, bounds);
      if (numPts.length > 0) {
        method = 'numerical';
        isApproximate = true;
        mayBeIncomplete = true;
        points = numPts.map((p, idx) => ({
          ...p,
          id: `cp-${idx + 1}`,
          isExact: false,
          inBounds: true,
          source: 'numerical',
        }));
        warnings.push('Sem solução algébrica fechada no SymPy; resultados obtidos por aproximação numérica dentro da janela atual e sujeitos a busca incompleta.');
      }
    }
  } else {
    method = 'numerical';
    isApproximate = true;
    mayBeIncomplete = true;

    const numPts = findCriticalPoints(analysis, bounds);
    points = numPts.map((p, idx) => ({
      ...p,
      id: `cp-${idx + 1}`,
      isExact: false,
      inBounds: true,
      source: 'numerical',
    }));

    if (sympyFailed) {
      warnings.push('Não foi possível executar o motor simbólico SymPy; exibindo aproximação numérica na janela visível (a busca pode estar incompleta).');
    } else if (sympyRes && !sympyRes.algebraicSolved) {
      warnings.push('Sistema sem solução algébrica fechada; pontos críticos aproximados numericamente na janela atual (a busca pode estar incompleta).');
    } else {
      warnings.push('Resultado numérico aproximado na janela atual enquanto o SymPy não está carregado (a busca pode estar incompleta).');
    }
  }

  // Garante classificação consistente em pontos numéricos
  points = points.map((p, idx) => {
    const cls = p.type ? { type: p.type, label: LABEL_MAP[p.type] || p.label, D: p.D } : classifyCriticalPoint(p.fxx, p.fyy, p.fxy);
    return { ...p, id: `cp-${idx + 1}`, type: cls.type, label: cls.label };
  });

  const outsideBoundsCount = points.filter((p) => p.inBounds === false).length;

  return {
    ok: true,
    analysis,
    method,
    isApproximate,
    mayBeIncomplete,
    warnings,
    parametricFamilies,
    points,
    outsideBoundsCount,
    sympyLatex: sympyRes
      ? {
          fLatex: sympyRes.fLatex,
          fxLatex: sympyRes.fxLatex,
          fyLatex: sympyRes.fyLatex,
          fxxLatex: sympyRes.fxxLatex,
          fyyLatex: sympyRes.fyyLatex,
          fxyLatex: sympyRes.fxyLatex,
          dLatex: sympyRes.dLatex,
        }
      : null,
  };
}
