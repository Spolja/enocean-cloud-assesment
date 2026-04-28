import { z } from 'zod';

export const INTERVAL_MS: Record<string, number> = {
  '1m': 60_000,
  '5m': 300_000,
  '1h': 3_600_000,
  '1d': 86_400_000,
};

export const getAggregateSchema = z
  .object({
    from: z.coerce.number().int().positive(),
    to: z.coerce.number().int().positive(),
    interval: z.enum(['1m', '5m', '1h', '1d']),
  })
  .refine((q) => q.from <= q.to, {
    message: 'from must be less than or equal to to',
  });

export type GetAggregateType = z.infer<typeof getAggregateSchema>;