import { KONTO, type Env } from '@parto/suite-kit';

/** test-konto.parto.at, localhost and preview builds are test; konto.parto.at is production. */
export function envFor(host: string): Env {
  return host === 'konto.parto.at' ? 'prod' : 'test';
}

export const ENV: Env = envFor(typeof location === 'undefined' ? '' : location.hostname);
export const KONTO_CFG = KONTO[ENV];
