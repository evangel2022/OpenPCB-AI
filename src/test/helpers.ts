// SPDX-License-Identifier: Apache-2.0
// Test helpers: reset the zustand store to a clean demo state before each test.
import { useStore, initialUi } from '../core/state/store';
import { buildInitialDemoData } from '../core/services/mockServices';

export function resetStore() {
  const data = buildInitialDemoData();
  useStore.setState({ data, ui: initialUi(data) });
}

export { useStore };
