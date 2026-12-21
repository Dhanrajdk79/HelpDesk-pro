import { BadRequestException, ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { PrismaService } from '../prisma/prisma.service';
import { PUBLIC_USER_SELECT } from '../users/user-select';
import { ChangePasswordDto, LoginDto, RegisterDto, UpdateProfileDto } from './dto/auth.dto';
import * as bcrypt from 'bcrypt';
import { randomUUID } from 'crypto';
import { BCRYPT_ROUNDS, hashPassword, verifyPassword } from './password';

// A real bcrypt hash of a random value: comparing against it keeps response time the
// same whether or not the email exists (prevents account enumeration by timing).
const DUMMY_HASH = bcrypt.hashSync(randomUUID(), BCRYPT_ROUNDS);

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly audit: AuditLogsService,
  ) {}

  /** Self-registration always creates a CUSTOMER. Role is not accepted from the client. */
  async register(dto: RegisterDto, ip?: string) {
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (existing) throw new ConflictException('An account with this email already exists');
    const user = await this.prisma.user.create({
      data: { name: dto.name, email: dto.email, phone: dto.phone || null, role: 'CUSTOMER', passwordHash: await hashPassword(dto.password) },
      select: PUBLIC_USER_SELECT,
    });
    await this.audit.log({ actorId: user.id, action: 'USER_REGISTERED', entityType: 'User', entityId: user.id, ipAddress: ip });
    return { accessToken: await this.sign(user.id, user.role), user };
  }

  async login(dto: LoginDto, ip?: string) {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email } });
    const valid = await verifyPassword(dto.password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !valid) {
      await this.audit.log({ actorId: user?.id ?? null, action: 'LOGIN_FAILED', entityType: 'User', entityId: user?.id ?? null, after: { email: dto.email }, ipAddress: ip });
      throw new UnauthorizedException('Invalid email or password');
    }
    if (!user.isActive) {
      throw new UnauthorizedException('Your account has been deactivated. Please contact support.');
    }
    const updated = await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() }, select: PUBLIC_USER_SELECT });
    await this.audit.log({ actorId: user.id, action: 'LOGIN_SUCCESS', entityType: 'User', entityId: user.id, ipAddress: ip });
    return { accessToken: await this.sign(user.id, user.role), user: updated };
  }

  me(userId: string) {
    return this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: PUBLIC_USER_SELECT });
  }

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    return this.prisma.user.update({
      where: { id: userId },
      data: { ...(dto.name !== undefined ? { name: dto.name } : {}), ...(dto.phone !== undefined ? { phone: dto.phone || null } : {}) },
      select: PUBLIC_USER_SELECT,
    });
  }

  async changePassword(userId: string, dto: ChangePasswordDto, ip?: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await verifyPassword(dto.currentPassword, user.passwordHash))) {
      throw new BadRequestException('Current password is incorrect');
    }
    if (await verifyPassword(dto.newPassword, user.passwordHash)) {
      throw new BadRequestException('New password must be different from the current password');
    }
    await this.prisma.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(dto.newPassword) } });
    await this.audit.log({ actorId: userId, action: 'PASSWORD_CHANGED', entityType: 'User', entityId: userId, ipAddress: ip });
    return { message: 'Password changed successfully', accessToken: await this.sign(user.id, user.role) };
  }

  private sign(userId: string, role: string) {
    return this.jwt.signAsync({ sub: userId, role });
  }
}
