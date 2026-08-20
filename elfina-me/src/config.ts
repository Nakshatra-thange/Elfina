import { config as loadEnv } from "dotenv";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

loadEnv({ path: join(dirname(fileURLToPath(import.meta.url)), "..", ".env") });

export const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgres://elfina:elfina@localhost:5432/elfina_dev";

export const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6379";

export const PORT = Number(process.env.PORT ?? 3000);