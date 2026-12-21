import { Role } from '@prisma/client';

/** The authenticated user attached to every request by JwtAuthGuard. */
export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  /** Team ids the user belongs to (staff). */
  teamIds: string[];
  /** Team ids where the user has the team-lead flag. */
  leadTeamIds: string[];
}

export interface Paginated<T> {
  data: T[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
}
