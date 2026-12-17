// SPDX-License-Identifier: Apache-2.0
// 2D geometry primitives used by the UI prototype.
// Units: nanometres (nm) internally for PCB coordinates; helper conversions to mm/mil.
// These are UI types only — no EDA geometry computation is performed here.

export interface Point {
  x: number; // nm
  y: number; // nm
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Size {
  w: number;
  h: number;
}

export const NM_PER_MM = 1_000_000;
export const NM_PER_MIL = 25_400;

export const mm = (v: number): number => Math.round(v * NM_PER_MM);
export const mil = (v: number): number => Math.round(v * NM_PER_MIL);
export const toMm = (nm: number): number => nm / NM_PER_MM;

export const p = (x: number, y: number): Point => ({ x, y });
