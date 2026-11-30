/* Picks where SSPM keeps its data on this device and starts it */
import { handle } from './router.js';
import * as Sync from './sync.js';

export function detectMode() {
  if (window.SSPMNative) return 'local';
  if (window.claude && typeof window.claude.use === 'function') return window.SSPMSync ? 'agent' : 'claude';
  if (location.protocol === 'file:' || window.SSPM_STANDALONE) return 'local';
  return null; /* served by the SSPM server: use /api/v1 over the network */
}
export async function start(mode) {
  if (mode === 'local') await Sync.startLocal(); else await Sync.startClaude({ agent: mode === 'agent' });
  return Sync.state;
}
export { handle, Sync };
