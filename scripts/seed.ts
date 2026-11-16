import { createHash } from "node:crypto";
import { createPool } from "../src/server/db/connection";
import { lessonExamples } from "../src/features/discovery/examples";
import { subjects } from "../src/features/discovery/filters";

if(process.env.APP_ENV!=="development") throw new Error("Fixtures are development-only.");
const url=new URL(process.env.MIGRATION_DATABASE_URL??"");
if(!["localhost","127.0.0.1"].includes(url.hostname)) throw new Error("Development fixtures require a local database.");
const pool=createPool({...process.env,DATABASE_URL:url.toString()});
const id=(name:string)=>{const hash=createHash("sha256").update(`entrello-development:${name}`).digest("hex");return `${hash.slice(0,8)}-${hash.slice(8,12)}-${hash.slice(12,16)}-${hash.slice(16,20)}-${hash.slice(20,32)}`;};
const client=await pool.connect();
try {
  await client.query("BEGIN");
  await client.query('INSERT INTO auth_user(id,name,email,"emailVerified") VALUES(\'development-fixtures\',\'Development fixture parent\',\'fixtures@entrello.test\',false) ON CONFLICT DO NOTHING');
  for(const subject of subjects) {
    const slug=subject.toLowerCase();
    await client.query("INSERT INTO subject(id,name,icon) VALUES($1,$2,$1) ON CONFLICT DO NOTHING",[slug,subject]);
    await client.query("INSERT INTO topic(id,subject_id,slug,title) VALUES($1,$2,'first-discoveries','First discoveries') ON CONFLICT DO NOTHING",[id(`topic:${slug}`),slug]);
  }
  for(const lesson of lessonExamples) {
    await client.query("INSERT INTO lesson(id,owner_id,primary_topic_id) VALUES($1,'development-fixtures',$2) ON CONFLICT DO NOTHING",[id(lesson.slug),id(`topic:${lesson.subject.toLowerCase()}`)]);
    await client.query("INSERT INTO lesson_revision(id,lesson_id,revision_number,title,description,age_min,age_max,objectives,parent_guidance) VALUES($1,$2,1,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING",[id(`revision:${lesson.slug}`),id(lesson.slug),lesson.title,`Development fixture: ${lesson.description}`,lesson.ageMin,lesson.ageMax,JSON.stringify([lesson.objective]),lesson.materials]);
  }
  for(const [min,max] of [[3,5],[6,9],[10,13]]) {
    const pathId=id(`path:${min}`),revisionId=id(`path-revision:${min}`);
    await client.query("INSERT INTO learning_path(id,owner_id,subject_id) VALUES($1,'development-fixtures','geography') ON CONFLICT DO NOTHING",[pathId]);
    await client.query("INSERT INTO path_revision(id,path_id,revision_number,title,description,age_min,age_max) VALUES($1,$2,1,$3,'Private development fixture',$4,$5) ON CONFLICT DO NOTHING",[revisionId,pathId,`Discover together: ages ${min}–${max}`,min,max]);
    let position=1;
    for(const lesson of lessonExamples.filter(lesson=>lesson.ageMin>=min&&lesson.ageMax<=max)) await client.query("INSERT INTO path_item(path_revision_id,lesson_id,lesson_revision_id,position) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING",[revisionId,id(lesson.slug),id(`revision:${lesson.slug}`),position++]);
  }
  await client.query("COMMIT");
  console.log("Seeded seven subjects, private lesson outlines (upload page images in Studio) and paths spanning ages 3–13. Nothing was published.");
} catch(error){await client.query("ROLLBACK");throw error;} finally {client.release();await pool.end();}
