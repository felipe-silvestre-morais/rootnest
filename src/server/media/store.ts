import {S3Client,PutObjectCommand,GetObjectCommand,DeleteObjectCommand,HeadBucketCommand,ListObjectsV2Command} from '@aws-sdk/client-s3';
import {readStorageConfig} from '@/config/storage';
export function createObjectStore(env:Record<string,string|undefined>=process.env){
  const config=readStorageConfig(env);
  const client=new S3Client({...config,maxAttempts:2,requestHandler:{connectionTimeout:5000,requestTimeout:15000}});
  return {
    async put(key:string,body:Buffer,type:string){await client.send(new PutObjectCommand({Bucket:config.bucket,Key:key,Body:body,ContentType:type,CacheControl:'private, no-store'}));},
    async get(key:string){const response=await client.send(new GetObjectCommand({Bucket:config.bucket,Key:key}));if(!response.Body) throw new Error('Missing object');return Buffer.from(await response.Body.transformToByteArray());},
    async remove(key:string){await client.send(new DeleteObjectCommand({Bucket:config.bucket,Key:key}));},
    async check(){await client.send(new HeadBucketCommand({Bucket:config.bucket}));},
    // Every object key, for backups. Pages through the bucket 1,000 keys at a time.
    async list(prefix=''){const keys:string[]=[];let token:string|undefined;do{const page=await client.send(new ListObjectsV2Command({Bucket:config.bucket,Prefix:prefix||undefined,ContinuationToken:token}));keys.push(...(page.Contents??[]).flatMap(item=>item.Key?[item.Key]:[]));token=page.IsTruncated?page.NextContinuationToken:undefined;}while(token);return keys;},
    bucket:config.bucket,
    close(){client.destroy();}
  };
}
export type ObjectStore=ReturnType<typeof createObjectStore>;
let instance:ObjectStore|undefined;
export function getObjectStore(){return instance??=createObjectStore();}
