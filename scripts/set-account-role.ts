import { createPool } from "../src/server/db/connection";
const [email,role]=process.argv.slice(2);
if(!email || !["parent","moderator","admin"].includes(role)) throw new Error("Usage: npm run account:role -- EMAIL parent|moderator|admin");
const pool=createPool({...process.env,DATABASE_URL:process.env.MIGRATION_DATABASE_URL});
try {
  const result=await pool.query("UPDATE app_profile SET role=$1 WHERE user_id=(SELECT id FROM auth_user WHERE email=$2) RETURNING role",[role,email.trim().toLowerCase()]);
  if(!result.rowCount) throw new Error("No matching parent account was found.");
  console.log(`Account role updated to ${role}.`);
} finally {await pool.end();}
