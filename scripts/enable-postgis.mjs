import { PrismaClient } from '@prisma/client';
import dotenv from 'dotenv';
dotenv.config();

const prisma = new PrismaClient();

async function main() {
  try {
    console.log('Enabling PostGIS extension on Neon database...');
    await prisma.$executeRawUnsafe('CREATE EXTENSION IF NOT EXISTS postgis;');
    console.log('Successfully enabled PostGIS extension!');
  } catch (error) {
    console.error('Error enabling PostGIS:', error);
  } finally {
    await prisma.$disconnect();
  }
}

main();
