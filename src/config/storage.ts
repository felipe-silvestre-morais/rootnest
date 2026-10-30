export function readStorageConfig(env:Record<string,string|undefined>=process.env){
  const bucket=env.S3_BUCKET;
  if(!bucket||!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket)) throw new Error('Configure a private S3_BUCKET.');
  const development=env.APP_ENV==='development';
  let endpoint:string|undefined;
  if(env.S3_ENDPOINT){
    const url=new URL(env.S3_ENDPOINT);
    if(url.username||url.password||url.search||url.hash||url.pathname!=='/'||!['https:','http:'].includes(url.protocol)) throw new Error('S3_ENDPOINT must be an origin.');
    if(url.protocol!=='https:'&&(!development||!['localhost','127.0.0.1','[::1]'].includes(url.hostname))) throw new Error('Remote storage requires HTTPS.');
    endpoint=url.origin;
  }
  const key=env.S3_ACCESS_KEY_ID,secret=env.S3_SECRET_ACCESS_KEY;
  if((key&&!secret)||(!key&&secret)||(endpoint&&(!key||!secret))) throw new Error('Configure storage credentials together.');
  return {bucket,endpoint,region:env.S3_REGION||'us-east-1',forcePathStyle:!!endpoint,credentials:key&&secret?{accessKeyId:key,secretAccessKey:secret}:undefined};
}
