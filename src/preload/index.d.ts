import type { FisildaApi } from '../shared/types';

declare global {
  interface Window {
    fisilda: FisildaApi;
  }
}

export {};
