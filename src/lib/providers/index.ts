import { createLiveProviders } from './live';
import { createMockProviders } from './mock';
import type { DataMode, DataProviders } from './types';

export function getDataProviders(
  mode: DataMode = (process.env.DATA_MODE as DataMode | undefined) ?? 'mock',
): DataProviders {
  switch (mode) {
    case 'mock':
      return createMockProviders();
    case 'live':
      return createLiveProviders();
    default: {
      const exhaustiveCheck: never = mode;
      throw new Error(`Unsupported DATA_MODE: ${String(exhaustiveCheck)}`);
    }
  }
}

export type { DataMode, DataProviders } from './types';
