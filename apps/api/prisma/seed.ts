import { hash } from 'argon2';
import { prisma } from '../src/db.js';

const [email, password] = process.argv.slice(2);
if (!email || !password) {
  console.error('Usage: npm run db:seed -w @gwo/api -- <email> <password>');
  process.exit(1);
}
if (password.length < 8) {
  console.error('Password minimal 8 karakter');
  process.exit(1);
}
const passwordHash = await hash(password, { type: 2 }); // argon2id
const user = await prisma.user.upsert({
  where: { email },
  create: { email, passwordHash },
  update: { passwordHash },
  select: { id: true, email: true },
});
console.log(`Seeded user ${user.email} (${user.id})`);
await prisma.$disconnect();
