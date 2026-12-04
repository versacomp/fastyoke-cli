import { zodToJsonSchema } from 'zod-to-json-schema';
import { FyAppSpecSchema } from './schema.js';

/** Structural JSON Schema for fy-app.json — contributed to VS Code's JSON service
 *  for free completion/hover/structural validation. Semantic FSM checks live in
 *  validateSpecSemantics (JSON Schema cannot cross-reference states). */
export const FY_APP_JSON_SCHEMA: Record<string, unknown> =
  zodToJsonSchema(FyAppSpecSchema, { name: 'FyAppSpec', $refStrategy: 'none' }) as Record<string, unknown>;
