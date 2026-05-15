import { CAPABILITIES } from '../capabilities-data.js';

export async function runCapabilities(): Promise<void> {
  process.stdout.write(JSON.stringify(CAPABILITIES, null, 2) + '\n');
}
