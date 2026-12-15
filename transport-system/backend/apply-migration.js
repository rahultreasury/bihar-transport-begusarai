require('dotenv').config({ path: './.env' });
const express = require('express');
const { prisma } = require('./config/prisma');

const app = express();
app.use(express.json());

app.post('/apply-migration', async (req, res) => {
  try {
    await prisma.$executeRawUnsafe(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_enum
          WHERE typname = 'TripSourceType' AND enumlabel = 'MANUAL'
        ) THEN
          ALTER TYPE "TripSourceType" ADD VALUE 'MANUAL';
        END IF;
      END $$;
    `);
    res.json({ success: true, message: 'Migration applied' });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

app.listen(3001, () => {
  console.log('Migration server running on port 3001');
});
