import { z } from 'zod';

export const FyTransitionSchema = z.object({
  from:  z.string(),
  to:    z.string(),
  event: z.string(),
  guard: z.unknown().nullable(),
});

export const FyFieldSchema = z.object({
  name: z.string(),
  type: z.enum(['string', 'number', 'boolean', 'date']),
});

export const FyFsmSchema = z.object({
  initial_state: z.string(),
  states:        z.array(z.string()).min(1),
  transitions:   z.array(FyTransitionSchema),
}).refine(
  fsm => fsm.states.includes(fsm.initial_state),
  { message: 'initial_state must be a member of states' },
);

export const FyEntitySchema = z.object({
  name:   z.string(),
  fields: z.array(FyFieldSchema),
  fsm:    FyFsmSchema,
});

export const FyAppSpecSchema = z.object({
  fy_app_spec_version: z.literal('1'),
  name:                z.string().min(1),
  extension_id:        z.string().min(1),
  entities:            z.array(FyEntitySchema).min(1),
});

export type FyTransition = z.infer<typeof FyTransitionSchema>;
export type FyField      = z.infer<typeof FyFieldSchema>;
export type FyFsm        = z.infer<typeof FyFsmSchema>;
export type FyEntity     = z.infer<typeof FyEntitySchema>;
export type FyAppSpec    = z.infer<typeof FyAppSpecSchema>;
