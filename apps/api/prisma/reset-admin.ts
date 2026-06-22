/**
 * Break-glass admin password reset (data-preserving).
 *
 * Use when an admin is locked out: with PIN/email login removed, the only in-app recovery is another
 * admin resetting the password — useless if there's a single admin. This script resets ONE user's
 * password directly against the database, without an authenticated session and without wiping data
 * (unlike `prisma:reset`). It only touches `passwordHash` (and reactivates the account).
 *
 * Usage (from apps/api, with DATABASE_URL set in the environment / .env):
 *   npm run reset-admin -- <username> <newPassword>
 *   # or via env:
 *   RESET_USERNAME=admin RESET_PASSWORD='NewStrongPass123' npm run reset-admin
 *
 * Note: re-running `npm run db:seed` will NOT reset a forgotten password — seed.ts intentionally
 * leaves an existing passwordHash untouched. This script is the supported break-glass path.
 */
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const username = (process.argv[2] ?? process.env.RESET_USERNAME ?? '').trim();
  const password = process.argv[3] ?? process.env.RESET_PASSWORD ?? '';

  if (!username || !password) {
    console.error('Usage: npm run reset-admin -- <username> <newPassword>');
    console.error('   or: RESET_USERNAME=<u> RESET_PASSWORD=<p> npm run reset-admin');
    process.exitCode = 1;
    return;
  }
  if (password.length < 8) {
    console.error('Refusing to set a password shorter than 8 characters.');
    process.exitCode = 1;
    return;
  }

  const user = await prisma.user.findUnique({ where: { username } });
  if (!user) {
    console.error(`No user with username "${username}". Existing usernames:`);
    const all = await prisma.user.findMany({ select: { username: true, role: true } });
    for (const u of all) console.error(`  - ${u.username} (${u.role})`);
    process.exitCode = 1;
    return;
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await bcrypt.hash(password, 10), isActive: true },
  });
  console.log(`Password reset for "${username}" (${user.role}). The account is active; sign in with the new password.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
