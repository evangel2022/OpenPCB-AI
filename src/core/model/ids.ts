// SPDX-License-Identifier: Apache-2.0
// Stable ID helpers. All mock entities use deterministic, human-readable stable IDs
// (never array indexes) so cross-references survive reordering and remain traceable.

export type Id = string;

export const id = (prefix: string, raw: string | number): Id => `${prefix}:${raw}`;

export const asId = (value: string): Id => value;
