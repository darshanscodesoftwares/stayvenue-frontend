import { businessName } from './business';
import { z } from 'zod';

export const env = z
  .object({
    VITE_APP_NAME: z.string().trim().min(1).default(businessName),
    VITE_API_BASE_URL: z
      .union([z.literal('/api/v1'), z.url({ protocol: /^https?$/ })])
      .default('http://localhost:5011/api/v1'),
  })
  .safeParse({
    VITE_APP_NAME:
      import.meta.env.VITE_APP_NAME === 'StayVenue'
        ? businessName
        : import.meta.env.VITE_APP_NAME,
    VITE_API_BASE_URL: import.meta.env.VITE_API_BASE_URL,
  });
