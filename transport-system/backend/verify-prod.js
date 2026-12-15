const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
async function main() {
  const branch = await prisma.$queryRaw`SELECT current_setting('neon.branch_id', true) as branch_id`;
  console.log('Neon branch_id:', branch[0]?.branch_id);
  
  const roleDb = await prisma.$queryRaw`SELECT current_user as role, current_database() as database`;
  console.log('Role & Database:', roleDb[0]);
  
  const tables = ['admin', 'users', 'drivers', 'vehicleOwner', 'transportVehicle', 'enquiry', 'booking', 'trip', 'financialTransaction', 'tripAdvance', 'tripSettlement', 'partner', 'client'];
  for (const table of tables) {
    try {
      const count = await prisma[table].count();
      console.log(table + ':', count);
    } catch (e) {
      console.log(table + ': ERROR - ' + e.message);
    }
  }
}
main().catch(console.error).finally(() => prisma.$disconnect());
