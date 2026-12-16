/** Реквізити оператора персональних даних (content/company.json). */
import { z } from 'astro/zod';
import raw from '../../content/company.json';

const schema = z
  .object({
    _comment: z.string().optional(),
    name: z.object({ uk: z.string().trim(), ru: z.string().trim() }).strict(),
    edrpou: z.union([
      z.literal(''),
      z.string().regex(/^\d{8}(\d{2})?$/, 'ЄДРПОУ: 8 цифр (або 10 — РНОКПП ФОП)'),
    ]),
  })
  .strict();

export const company = schema.parse(raw);
/** Чи можна показувати документи з реквізитами компанії. */
export const companyReady = Boolean(company.name.uk && company.name.ru && company.edrpou);
