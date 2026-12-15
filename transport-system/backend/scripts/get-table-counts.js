const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  // Get all table names from information_schema
  const tables = await prisma.$queryRawUnsafe(`
    SELECT table_name 
    FROM information_schema.tables 
    WHERE table_schema = 'public' 
    AND table_type = 'BASE TABLE'
    ORDER BY table_name
  `);
  
  console.log('Found', tables.length, 'tables:');
  
  for (const t of tables) {
    try {
      const count = await prisma.$queryRawUnsafe(`SELECT COUNT(*) FROM "${t.table_name}"`);
      console.log(`${t.table_name}: ${count[0].count}`);
    } catch (e) {
      console.log(`${t.table_name}: ERROR - ${e.message}`);
    }
  }
  
  await prisma.$disconnect();
}

main().catch(console.error);