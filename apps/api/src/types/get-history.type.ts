import { z } from 'zod';

export const getHistorySchema = z
  .object({
    sensor: z.string().optional(),
    from: z.coerce.number().int().positive().optional(),
    to: z.coerce.number().int().positive().optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(200).default(50),
  })
  .refine((q) => q.from === undefined || q.to === undefined || q.from <= q.to, {
    message: 'from must be less than or equal to to',
  });

export type GetHistoryType = z.infer<typeof getHistorySchema>;