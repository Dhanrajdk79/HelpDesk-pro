import * as bcrypt from 'bcrypt';

export const BCRYPT_ROUNDS = 12;
/** At least 8 characters with at least one letter and one digit (BR-26). */
export const PASSWORD_PATTERN = /^(?=.*[A-Za-z])(?=.*\d).{8,72}$/;
export const PASSWORD_MESSAGE = 'Password must be 8-72 characters and contain at least one letter and one number';

export const hashPassword = (plain: string) => bcrypt.hash(plain, BCRYPT_ROUNDS);
export const verifyPassword = (plain: string, hash: string) => bcrypt.compare(plain, hash);
