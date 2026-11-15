import "server-only";
import { readAuthConfig } from "@/config/auth";
import { getPool } from "../db/client";
import { createParentAuth } from "./core";
import { createPool } from "../db/connection";

let instance: ReturnType<typeof createParentAuth> | undefined;
export function getAuth() {
  if(!instance){
    const pool=getPool(),config=readAuthConfig(process.env);
    instance=createParentAuth(pool,config,createPool(process.env,2,"auth"));
  }
  return instance;
}
