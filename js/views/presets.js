/**
 * Banco de exemplos clássicos de Cálculo II organizados por categoria.
 */

export const PRESET_CATEGORIES = [
  {
    id: 'extremos',
    title: 'Máximos e Mínimos',
    color: '#F89A7B',
    items: [
      {
        id: 'paraboloide-max',
        title: 'Paraboloide Côncavo',
        exprAscii: '-(x^2 + y^2) + 4',
        exprLatex: '-(x^2 + y^2) + 4',
        xMin: -3, xMax: 3, yMin: -3, yMax: 3,
        contourCount: 16,
        summary: 'Máximo global único em (0, 0).',
      },
      {
        id: 'paraboloide-deslocado',
        title: 'Mínimo Deslocado',
        exprAscii: 'x^2 + y^2 - 2*x + 4*y + 5',
        exprLatex: 'x^2 + y^2 - 2x + 4y + 5',
        xMin: -3, xMax: 5, yMin: -6, yMax: 2,
        contourCount: 18,
        summary: 'Mínimo local e global em (1, -2).',
      },
    ],
  },
  {
    id: 'selas',
    title: 'Pontos de Sela',
    color: '#D694C8',
    items: [
      {
        id: 'sela-hiperbolica',
        title: 'Paraboloide Hiperbólico',
        exprAscii: 'x^2 - y^2',
        exprLatex: 'x^2 - y^2',
        xMin: -3, xMax: 3, yMin: -3, yMax: 3,
        contourCount: 18,
        summary: 'Sela clássica na origem (0, 0).',
      },
      {
        id: 'sela-cubica',
        title: 'Sela Cúbica',
        exprAscii: 'x^3 - 3*x*y + y^3',
        exprLatex: 'x^3 - 3xy + y^3',
        xMin: -2.5, xMax: 2.5, yMin: -2.5, yMax: 2.5,
        contourCount: 22,
        summary: 'Sela em (0, 0) e mínimo local em (1, 1).',
      },
    ],
  },
  {
    id: 'multiplos',
    title: 'Múltiplos Críticos',
    color: '#7B99D6',
    items: [
      {
        id: 'cubica-separavel',
        title: 'Quatro Pontos Críticos',
        exprAscii: 'x^3 - 3*x + y^3 - 3*y',
        exprLatex: 'x^3 - 3x + y^3 - 3y',
        xMin: -2.5, xMax: 2.5, yMin: -2.5, yMax: 2.5,
        contourCount: 22,
        summary: 'Apresenta 1 máximo, 1 mínimo e 2 pontos de sela.',
      },
      {
        id: 'gaussiana-dupla',
        title: 'Picos e Vales Gaussianos',
        exprAscii: 'x*y*exp(-(x^2 + y^2)/2)',
        exprLatex: 'xy \\cdot e^{-\\frac{x^2 + y^2}{2}}',
        xMin: -3, xMax: 3, yMin: -3, yMax: 3,
        contourCount: 20,
        summary: 'Dois máximos, dois mínimos e uma sela central.',
      },
      {
        id: 'ondas-trig',
        title: 'Superfície Senoidal',
        exprAscii: 'sin(x)*cos(y)',
        exprLatex: '\\sin(x)\\cos(y)',
        xMin: -3.5, xMax: 3.5, yMin: -3.5, yMax: 3.5,
        contourCount: 18,
        summary: 'Rede periódica de máximos, mínimos e selas.',
      },
    ],
  },
  {
    id: 'especiais',
    title: 'Casos Especiais',
    color: '#68B7D6',
    items: [
      {
        id: 'quarta-potencia',
        title: 'Hessiana Nula (D = 0)',
        exprAscii: 'x^4 + y^4',
        exprLatex: 'x^4 + y^4',
        xMin: -2.5, xMax: 2.5, yMin: -2.5, yMax: 2.5,
        contourCount: 16,
        summary: 'Teste da Hessiana inconclusivo em (0, 0).',
      },
      {
        id: 'semiesfera',
        title: 'Semiesfera (Domínio Restrito)',
        exprAscii: 'sqrt(9 - x^2 - y^2)',
        exprLatex: '\\sqrt{9 - x^2 - y^2}',
        xMin: -3.5, xMax: 3.5, yMin: -3.5, yMax: 3.5,
        contourCount: 16,
        summary: 'Definida apenas para x² + y² ≤ 9.',
      },
      {
        id: 'logaritmo-radial',
        title: 'Poço Logarítmico',
        exprAscii: 'ln(x^2 + y^2 + 1)',
        exprLatex: '\\ln(x^2 + y^2 + 1)',
        xMin: -4, xMax: 4, yMin: -4, yMax: 4,
        contourCount: 16,
        summary: 'Mínimo global em (0, 0) com f(0,0) = 0.',
      },
    ],
  },
];

export const ANALYZER_QUICK_PRESETS = [
  {
    id: 'an-sela-cubica',
    title: 'Sela Cúbica',
    exprAscii: 'x^3 - 3*x*y + y^3',
    exprLatex: 'x^3 - 3xy + y^3',
    xMin: -2.5, xMax: 2.5, yMin: -2.5, yMax: 2.5,
  },
  {
    id: 'an-quatro',
    title: 'Quatro Críticos',
    exprAscii: 'x^3 - 3*x + y^3 - 3*y',
    exprLatex: 'x^3 - 3x + y^3 - 3y',
    xMin: -2.5, xMax: 2.5, yMin: -2.5, yMax: 2.5,
  },
  {
    id: 'an-fracs',
    title: 'Raízes Fracionárias',
    exprAscii: 'x^2 + x*y + y^2 - 3*x - 2*y',
    exprLatex: 'x^2 + xy + y^2 - 3x - 2y',
    xMin: -3, xMax: 4, yMin: -3, yMax: 4,
  },
  {
    id: 'an-hessiana-nula',
    title: 'Hessiana Nula (D = 0)',
    exprAscii: 'x^4 + y^4',
    exprLatex: 'x^4 + y^4',
    xMin: -2.5, xMax: 2.5, yMin: -2.5, yMax: 2.5,
  },
  {
    id: 'an-familia',
    title: 'Curva Crítica (x = y)',
    exprAscii: '(x - y)^2',
    exprLatex: '(x - y)^2',
    xMin: -3, xMax: 3, yMin: -3, yMax: 3,
  },
  {
    id: 'an-periodica',
    title: 'Periódica',
    exprAscii: 'sin(x)*cos(y)',
    exprLatex: '\\sin(x)\\cos(y)',
    xMin: -3.5, xMax: 3.5, yMin: -3.5, yMax: 3.5,
  },
];

export const LAGRANGE_PRESETS = [
  {
    id: 'lag-circulo-linear',
    title: 'Linear no Círculo',
    fAscii: 'x + 2*y',
    fLatex: 'x + 2y',
    gAscii: 'x^2 + y^2',
    gLatex: 'x^2 + y^2',
    kAscii: '5',
    xMin: -3.2, xMax: 3.2, yMin: -3.2, yMax: 3.2,
  },
  {
    id: 'lag-sela-circulo',
    title: 'Sela no Círculo Unitário',
    fAscii: 'x^2 - y^2',
    fLatex: 'x^2 - y^2',
    gAscii: 'x^2 + y^2',
    gLatex: 'x^2 + y^2',
    kAscii: '1',
    xMin: -2, xMax: 2, yMin: -2, yMax: 2,
  },
  {
    id: 'lag-elipse',
    title: 'Produto na Elipse',
    fAscii: 'x*y',
    fLatex: 'xy',
    gAscii: 'x^2/4 + y^2',
    gLatex: '\\frac{x^2}{4} + y^2',
    kAscii: '1',
    xMin: -2.8, xMax: 2.8, yMin: -2, yMax: 2,
  },
  {
    id: 'lag-reta',
    title: 'Distância à Reta',
    fAscii: 'x^2 + y^2',
    fLatex: 'x^2 + y^2',
    gAscii: '2*x + y',
    gLatex: '2x + y',
    kAscii: '5',
    xMin: -2, xMax: 4, yMin: -2, yMax: 4,
  },
  {
    id: 'lag-quadratica',
    title: 'Forma Quadrática',
    fAscii: '4*x^2 + y^2 - 2*x*y',
    fLatex: '4x^2 + y^2 - 2xy',
    gAscii: 'x^2 + y^2',
    gLatex: 'x^2 + y^2',
    kAscii: '1',
    xMin: -2, xMax: 2, yMin: -2, yMax: 2,
  },
  {
    id: 'lag-transcendental',
    title: 'Exponencial (Numérico)',
    fAscii: 'exp(x) + y^2',
    fLatex: 'e^x + y^2',
    gAscii: 'x^2 + y^2',
    gLatex: 'x^2 + y^2',
    kAscii: '2',
    xMin: -2.5, xMax: 2.5, yMin: -2.5, yMax: 2.5,
  },
];

export function getAllPresets() {
  return PRESET_CATEGORIES.flatMap((cat) =>
    cat.items.map((item) => ({ ...item, categoryTitle: cat.title, categoryColor: cat.color }))
  );
}

export function findPresetById(id) {
  return getAllPresets().find((p) => p.id === id) || null;
}
