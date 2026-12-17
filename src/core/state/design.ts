// SPDX-License-Identifier: Apache-2.0
// Design tokens (single source of truth for canvas + CSS via custom properties).
// Professional EDA Dark Workspace palette.

export const palette = {
  // Surfaces
  bg0: '#0b0e12', // deepest
  bg1: '#11151b', // app chrome
  bg2: '#161b22', // panels
  bg3: '#1c232c', // raised inputs / headers
  bg4: '#232c37', // hover
  bg5: '#2b3542', // active
  canvasBg: '#0c1015',
  canvasBgAlt: '#0a0d11',

  // Borders
  border: '#28313c',
  borderSoft: '#1f2731',
  borderStrong: '#3a4757',

  // Text
  text: '#e6edf5',
  textMuted: '#9aa7b8',
  textDim: '#6c7a8c',
  textFaint: '#4d5968',

  // Accents
  accent: '#3b9eff',
  accentBright: '#62b6ff',
  accentDim: '#1e5fa8',
  accentSoft: 'rgba(59, 158, 255, 0.14)',

  // Semantic
  success: '#3fb950',
  successSoft: 'rgba(63, 185, 80, 0.14)',
  warning: '#d29922',
  warningBright: '#f0b429',
  warningSoft: 'rgba(210, 153, 34, 0.14)',
  error: '#f85149',
  errorSoft: 'rgba(248, 81, 73, 0.14)',
  info: '#58a6ff',
  infoSoft: 'rgba(88, 166, 255, 0.14)',
  purple: '#a371f7',
  teal: '#2dd4bf',

  // Schematic colors
  schSheet: '#0f141a',
  schFrame: '#33414f',
  schGridMinor: 'rgba(120, 140, 160, 0.07)',
  schGridMajor: 'rgba(120, 140, 160, 0.16)',
  schWire: '#3fb950',
  schWireDim: '#2a7a38',
  schGraphic: '#8b98a8',
  schSymbolStroke: '#e7c15b',
  schSymbolFill: '#1b232d',
  schSymbolBody: '#f2d27a',
  schPin: '#d6b25e',
  schPinName: '#9fb0c3',
  schRef: '#e6edf5',
  schValue: '#8fa3b8',
  schNetLabel: '#f2b84b',
  schPower: '#e05252',
  schLinkHighlight: '#ffd166',

  // PCB layer colors
  layer: {
    fcu: '#e04848',
    bcu: '#3b82f6',
    in1: '#c084fc',
    in2: '#f472b6',
    fsilk: '#f5f5f5',
    bsilk: '#c9d1d9',
    fmask: '#8b5cf6',
    bmask: '#6d28d9',
    edge: '#e8c547',
    drill: '#9aa7b8',
    dwgs: '#79c0ff',
    cmts: '#9aa7b8',
  },
  pcbOutline: '#e8c547',
  pcbBoardFill: '#10161d',
  pcbPadCopper: '#e0b34a',
  pcbPadHole: '#0b0e12',
  pcbVia: '#c9d1d9',
  pcbZoneFill: 'rgba(224, 72, 72, 0.16)',
  pcbZoneFillBack: 'rgba(59, 130, 246, 0.16)',
  pcbRatsnest: 'rgba(160, 190, 220, 0.35)',
  pcbSelection: '#ffd166',
  pcbHover: 'rgba(255, 255, 255, 0.55)',
  pcbGridMinor: 'rgba(120, 140, 160, 0.06)',
  pcbGridMajor: 'rgba(120, 140, 160, 0.13)',
  pcbText: '#d7e0ea',
} as const;

export const typography = {
  fontUi: '"Segoe UI Variable", "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", system-ui, sans-serif',
  fontMono: '"Cascadia Code", "Cascadia Mono", Consolas, "JetBrains Mono", monospace',
  size: { xs: 10, sm: 11, md: 12, lg: 13, xl: 15 },
} as const;

export const layout = {
  topbarHeight: 42,
  wsBarHeight: 36,
  statusHeight: 24,
  leftWidth: 264,
  rightWidth: 304,
  bottomHeight: 210,
  tabHeight: 34,
} as const;

export const layerColor = (layerId: string): string => {
  switch (layerId) {
    case 'F.Cu':
      return palette.layer.fcu;
    case 'B.Cu':
      return palette.layer.bcu;
    case 'In1.Cu':
      return palette.layer.in1;
    case 'In2.Cu':
      return palette.layer.in2;
    case 'F.Silkscreen':
      return palette.layer.fsilk;
    case 'B.Silkscreen':
      return palette.layer.bsilk;
    case 'F.Mask':
      return palette.layer.fmask;
    case 'B.Mask':
      return palette.layer.bmask;
    case 'Edge.Cuts':
      return palette.layer.edge;
    case 'Drill':
      return palette.layer.drill;
    case 'Dwgs.User':
      return palette.layer.dwgs;
    case 'Cmts.User':
      return palette.layer.cmts;
    default:
      return palette.textMuted;
  }
};
