// Connexion partagée à Postgres (Neon) via postgres.js
// Utilisable dans les API routes (Node runtime uniquement).
//
// La connexion est initialisée au premier accès SQL, pas à l'import du module.
// Next.js peut ainsi compiler les routes sans exiger DATABASE_URL au build.

import postgres from "postgres";

const globalForDb = globalThis;
let sqlClient;

function getSqlClient() {
  if (sqlClient) return sqlClient;

  // En développement, on réutilise la même connexion entre les recharges à chaud.
  if (process.env.NODE_ENV !== "production" && globalForDb.__fasoshop_sql) {
    sqlClient = globalForDb.__fasoshop_sql;
    return sqlClient;
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error(
      "DATABASE_URL manquant — configure cette variable d'environnement avant d'utiliser la base de données.",
    );
  }

  sqlClient = postgres(databaseUrl, { ssl: "require" });

  if (process.env.NODE_ENV !== "production") {
    globalForDb.__fasoshop_sql = sqlClient;
  }

  return sqlClient;
}

const sql = new Proxy(function sqlProxy() {}, {
  apply(_target, thisArg, args) {
    return Reflect.apply(getSqlClient(), thisArg, args);
  },
  get(target, property, receiver) {
    // Ne pas initialiser PostgreSQL pour les propriétés natives de la fonction.
    if (property === "then") return undefined;
    if (Reflect.has(target, property)) {
      return Reflect.get(target, property, receiver);
    }

    const client = getSqlClient();
    const value = Reflect.get(client, property, client);
    return typeof value === "function" ? value.bind(client) : value;
  },
});

export default sql;
