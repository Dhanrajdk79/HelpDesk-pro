import { z } from 'zod';

/** Mirrors the backend rule (BR-26): 8-72 characters with a letter and a number. */
export const passwordSchema = z
  .string()
  .min(8, 'At least 8 characters')
  .max(72, 'At most 72 characters')
  .regex(/[A-Za-z]/, 'Include at least one letter')
  .regex(/\d/, 'Include at least one number');

export const phoneSchema = z
  .string()
  .trim()
  .regex(/^[0-9+()\-\s]{0,20}$/, 'Enter a valid phone number')
  .optional()
  .or(z.literal(''));
