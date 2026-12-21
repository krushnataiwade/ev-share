/**
 * Gives an existing account the ADMIN role: `npm run make-admin -w @ev-share/api -- someone@example.com`.
 * Runs against the database in DATABASE_URL (apps/api/.env). There is deliberately no API for this.
 */
import { prisma } from './lib/prisma';

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) throw new Error('Usage: npm run make-admin -w @ev-share/api -- <email>');
  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, roles: true },
  });
  if (!user) throw new Error(`No account with the email ${email}. Register it first.`);
  if (user.roles.includes('ADMIN')) {
    console.log(`${email} is already an admin.`);
    return;
  }
  await prisma.user.update({ where: { id: user.id }, data: { roles: [...user.roles, 'ADMIN'] } });
  console.log(`${email} is now an admin. Sign out and in again to see the Admin page.`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
