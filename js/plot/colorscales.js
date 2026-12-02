/**
 * Paletas de cores, tema Plotly (claro/escuro) e metadados visuais dos pontos críticos.
 */

const PASTEL = [
  [0.0, '#68B7D6'],  // Azul céu
  [0.25, '#7B99D6'], // Azul lavanda
  [0.5, '#D694C8'],  // Rosa orquídea
  [0.75, '#F89A7B'], // Coral
  [1.0, '#F7C99B'],  // Pêssego
];

const INDIGO_TEAL = [
  [0.0, '#1e3a8a'],
  [0.25, '#3b82f6'],
  [0.5, '#14b8a6'],
  [0.75, '#f59e0b'],
  [1.0, '#ef4444'],
];

export const COLORSCALES = {
  pastel: PASTEL,
  indigoTeal: INDIGO_TEAL,
  plotnote: PASTEL,
  Viridis: 'Viridis',
  viridis: 'Viridis',
  Cividis: 'Cividis',
  cividis: 'Cividis',
  RdBu: 'RdBu',
  rdbu: 'RdBu',
};

export function resolveColorscale(key) {
  return COLORSCALES[key] || PASTEL;
}

export const CRITICAL_STYLE = {
  max: {
    label: 'Máximo local',
    color: '#F89A7B',
    darkColor: '#F89A7B',
    symbol2d: 'circle',
    symbol3d: 'circle',
  },
  min: {
    label: 'Mínimo local',
    color: '#68B7D6',
    darkColor: '#68B7D6',
    symbol2d: 'diamond',
    symbol3d: 'diamond',
  },
  saddle: {
    label: 'Ponto de sela',
    color: '#D694C8',
    darkColor: '#D694C8',
    symbol2d: 'x',
    symbol3d: 'cross',
  },
  inconclusive: {
    label: 'Teste inconclusivo',
    color: '#D6D6C4',
    darkColor: '#B6B6A4',
    symbol2d: 'square',
    symbol3d: 'square',
  },
};

export function getCriticalColor(type, isDark) {
  const cfg = CRITICAL_STYLE[type] || CRITICAL_STYLE.inconclusive;
  return isDark ? cfg.darkColor : cfg.color;
}

export function getPlotlyTheme(isDark) {
  if (isDark) {
    return {
      paperBg: 'rgba(0,0,0,0)',
      plotBg: '#191B28',
      gridColor: 'rgba(242, 239, 234, 0.08)',
      zeroLineColor: 'rgba(242, 239, 234, 0.22)',
      textColor: '#EAE6DF',
      mutedText: '#9DA3B8',
      contourLineColor: 'rgba(242, 239, 234, 0.36)',
      gradientColor: 'rgba(242, 239, 234, 0.68)',
      inspectedColor: '#F89A7B',
      markerOutline: '#14151F',
    };
  }
  return {
    paperBg: 'rgba(0,0,0,0)',
    plotBg: 'rgba(255, 255, 255, 0.56)',
    gridColor: 'rgba(31, 35, 48, 0.075)',
    zeroLineColor: 'rgba(31, 35, 48, 0.2)',
    textColor: '#1F2330',
    mutedText: '#6F768B',
    contourLineColor: 'rgba(31, 35, 48, 0.32)',
    gradientColor: 'rgba(31, 35, 48, 0.6)',
    inspectedColor: '#E57958',
    markerOutline: '#1F2330',
  };
}
