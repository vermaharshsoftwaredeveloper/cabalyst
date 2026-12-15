import dotenv from "dotenv";
import path from "path";

const env = process.env.NODE_ENV || "development";

const envFile = `.env.${env}`;

dotenv.config({ path: path.resolve(process.cwd(), envFile) });

console.log(`Loaded environment: ${env.toUpperCase()} (${envFile})`);
