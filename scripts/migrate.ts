import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { Pool } from "pg";

if(existsSync(".env.local"))process.loadEnvFile(".env.local");
async function main(){
  const connectionString=process.env.DIRECT_DATABASE_URL||process.env.DATABASE_URL;
  if(!connectionString)throw new Error("DIRECT_DATABASE_URL or DATABASE_URL is required");
  const client=new Pool({connectionString,max:1});
  try {await client.query(await readFile(resolve("db/schema.sql"),"utf8"));console.log("Database schema ready");}
  finally {await client.end();}
}
void main();
