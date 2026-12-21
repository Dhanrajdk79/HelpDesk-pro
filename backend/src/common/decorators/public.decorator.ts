import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';
/** Marks a route that does not require a JWT (login, register, health). */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
