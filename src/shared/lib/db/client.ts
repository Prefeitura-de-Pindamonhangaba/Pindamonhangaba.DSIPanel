import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { getEnv } from "@/shared/lib/env";
// A conexão é criada somente quando um repository solicita acesso ao banco.
export function createDatabase() {
  const client = postgres(getEnv().DATABASE_URL, {
    max: 5,
    connect_timeout: 10,
    // Em desenvolvimento o Next recompila módulos e cria novos pools; sem
    // `idle_timeout` as conexões antigas ficam abertas até estourar
    // `max_connections` do PostgreSQL.
    idle_timeout: 20,
    max_lifetime: 60 * 10,
  });
  return { db: drizzle(client), close: () => client.end() };
}

let database: ReturnType<typeof createDatabase> | undefined;
export function getDatabase() {
  database ??= createDatabase();
  return database.db;
}
