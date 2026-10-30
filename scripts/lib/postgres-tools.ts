import {spawn} from 'node:child_process';
import {createReadStream,createWriteStream} from 'node:fs';

// Runs pg_dump/pg_restore from PATH. Locally, when they are not installed, the same
// tools run inside the Compose postgres container instead.
export type PgTool='pg_dump'|'pg_restore';
function run(command:string,args:string[],options:{input?:string;output?:string}){
  return new Promise<void>((resolve,reject)=>{
    const child=spawn(command,args,{stdio:[options.input?'pipe':'ignore',options.output?'pipe':'inherit','pipe']});
    let stderr='';child.stderr!.on('data',chunk=>{stderr+=chunk;});
    if(options.input)createReadStream(options.input).pipe(child.stdin!);
    const output=options.output?createWriteStream(options.output):null;
    if(output)child.stdout!.pipe(output);
    child.on('error',reject);
    child.on('close',code=>{
      if(code!==0)return reject(Object.assign(new Error(`${command} exited with ${code}: ${stderr.trim().split('\n').slice(-3).join(' ')}`),{code:'EXIT'}));
      if(output&&!output.writableFinished)output.on('finish',()=>resolve());else resolve();
    });
  });
}
export async function pgTool(tool:PgTool,databaseUrl:string,args:string[],files:{input?:string;output?:string}){
  const url=new URL(databaseUrl),local=['localhost','127.0.0.1'].includes(url.hostname)&&process.env.APP_ENV==='development';
  try{
    await run(process.env[tool==='pg_dump'?'PG_DUMP':'PG_RESTORE']??tool,[`--dbname=${databaseUrl}`,...args],files);
  }catch(error){
    if(!local||(error as {code?:string}).code!=='ENOENT')throw error;
    // Inside the container the server trusts its own socket; only the user and database are passed.
    await run('docker',['compose','exec','-T','postgres',tool,'-U',decodeURIComponent(url.username),'-d',url.pathname.slice(1),...args],files);
  }
}
