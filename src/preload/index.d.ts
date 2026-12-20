import type { SozyazApi } from '../shared/types';

declare global {
  interface Window {
    sozyaz: SozyazApi;
  }
}

export {};
