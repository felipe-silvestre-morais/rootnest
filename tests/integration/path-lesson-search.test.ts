import {randomUUID} from 'node:crypto';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {createPool} from '@/server/db/connection';
import {withContentActor} from '@/server/db/content-context';
import {approveForTest,imagePageForTest} from './editorial-helpers';
import {defaultPlannedOptions} from '@/features/paths/document';
import {createPath,getAdminPath,pathLessonQuery,pathOptions,savePath,searchPathLessons} from '@/server/paths/service';
if(!process.env.TEST_DATABASE_URL||!new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test'))throw new Error('Isolated test database required');
const pool=createPool({...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL}),owner=createPool({...process.env,DATABASE_URL:process.env.TEST_MIGRATION_DATABASE_URL});
const admin=`path-search-admin-${randomUUID()}`,member=`path-search-member-${randomUUID()}`,subject=`path-search-${randomUUID().slice(0,8)}`;
const lessonIds:string[]=[],revisions:string[]=[],paths:string[]=[];let shapes:string,counting:string;
const query=(params:Record<string,string>={})=>pathLessonQuery({subject,...params});
// Oldest first: Circles (all ages, Shapes) is published first, then Triangles (ages 6–9, a challenging quiz), then a lesson in Counting. Squares stays a draft.
const lessons=[{title:'Circles all around',topic:()=>shapes,ages:[3,13],type:'explain',difficulty:'introductory',publish:true,tags:['round']},
  {title:'Triangle hunt',topic:()=>shapes,ages:[6,9],type:'quiz',difficulty:'challenging',publish:true,tags:['corners']},
  {title:'Counting buttons',topic:()=>counting,ages:[3,13],type:'hands-on',difficulty:'introductory',publish:true,tags:['numbers']},
  {title:'Squares draft',topic:()=>shapes,ages:[3,13],type:'explain',difficulty:'introductory',publish:false,tags:[]}];
beforeAll(async()=>{
  for(const id of [admin,member])await owner.query('INSERT INTO auth_user(id,name,email,"emailVerified") VALUES($1,$1,$2,true)',[id,`${id}@example.test`]);
  await owner.query("UPDATE app_profile SET role='admin' WHERE user_id=$1",[admin]);
  await owner.query('INSERT INTO subject(id,name) VALUES($1,$1)',[subject]);
  shapes=(await owner.query("INSERT INTO topic(subject_id,slug,title) VALUES($1,'shapes','Shapes') RETURNING id",[subject])).rows[0].id;
  counting=(await owner.query("INSERT INTO topic(subject_id,slug,title) VALUES($1,'counting','Counting') RETURNING id",[subject])).rows[0].id;
  for(const item of lessons){
    const lesson=(await owner.query('INSERT INTO lesson(owner_id,primary_topic_id) VALUES($1,$2) RETURNING id',[admin,item.topic()])).rows[0].id;lessonIds.push(lesson);
    const revision=(await owner.query("INSERT INTO lesson_revision(lesson_id,revision_number,title,age_min,age_max,activity_type,difficulty,tags,objectives,parent_guidance) VALUES($1,1,$2,$3,$4,$5,$6,$7,$8,'Explore together') RETURNING id",
      [lesson,item.title,item.ages[0],item.ages[1],item.type,item.difficulty,JSON.stringify(item.tags),JSON.stringify(['Notice shapes'])])).rows[0].id;revisions.push(revision);
    const client=await owner.connect();try{await client.query('BEGIN');await imagePageForTest(client,revision,admin);await client.query('COMMIT');}finally{client.release();}
    if(item.publish)await withContentActor(pool,admin,client=>approveForTest(client,revision));
  }
});
afterAll(async()=>{
  for(const table of ['path_revision','lesson_revision'])await owner.query(`ALTER TABLE ${table} DISABLE TRIGGER USER`);
  try{await owner.query("UPDATE lesson_revision SET approved_at=null,status='draft',visibility='private' WHERE lesson_id=ANY($1)",[lessonIds]);}
  finally{for(const table of ['path_revision','lesson_revision'])await owner.query(`ALTER TABLE ${table} ENABLE TRIGGER USER`);}
  if(paths.length)await owner.query('DELETE FROM learning_path WHERE id=ANY($1)',[paths]);
  await owner.query('DELETE FROM lesson WHERE id=ANY($1)',[lessonIds]);
  await owner.query('DELETE FROM auth_user WHERE id=ANY($1)',[[admin,member]]);
  for(const topic of [shapes,counting])if(topic)await owner.query('DELETE FROM topic WHERE id=$1',[topic]);
  await owner.query('DELETE FROM subject WHERE id=$1',[subject]);await pool.end();await owner.end();
});
describe('add existing lessons to a path',()=>{
  it('lists published lessons only, newest first, with their subject and topic',async()=>{
    const result=await searchPathLessons(pool,admin,query());
    expect(result.items.map(item=>item.title)).toEqual(['Counting buttons','Triangle hunt','Circles all around']);
    expect(result).toMatchObject({total:3,more:false});expect(result.items[1]).toMatchObject({subject,topic:'Shapes',activity_type:'quiz',difficulty:'challenging',age_min:6,age_max:9});
    expect(result.items[0].published_at).toBeTruthy();
  });
  it('filters by words, topic, lesson type, difficulty and the path ages',async()=>{
    const titles=async(params:Record<string,string>)=>(await searchPathLessons(pool,admin,query(params))).items.map(item=>item.title);
    expect(await titles({q:'triangle'})).toEqual(['Triangle hunt']);
    expect(await titles({q:'shapes hunt'})).toEqual(['Triangle hunt']);
    expect(await titles({q:'round'})).toEqual(['Circles all around']);
    expect(await titles({topic:shapes})).toEqual(['Triangle hunt','Circles all around']);
    expect(await titles({type:'hands-on'})).toEqual(['Counting buttons']);
    expect(await titles({difficulty:'challenging'})).toEqual(['Triangle hunt']);
    expect(await titles({ageMin:'4',ageMax:'12'})).toEqual(['Counting buttons','Circles all around']);
    expect(await titles({q:'100%_'})).toEqual([]);
  });
  it('pages through the results and drops filters it does not understand',async()=>{
    expect(pathLessonQuery({subject:'bad id!',topic:'nope',type:'essay',difficulty:'easy',ageMin:'9',ageMax:'4',offset:'-3'})).toEqual({q:'',subject:null,topic:null,type:null,difficulty:null,ageMin:null,ageMax:null,offset:0});
    const second=await searchPathLessons(pool,admin,query({offset:'2'}));
    expect(second.items.map(item=>item.title)).toEqual(['Circles all around']);expect(second.total).toBe(3);
    const options=await pathOptions(pool,admin);
    expect(options.topics.filter(topic=>topic.subjectId===subject).map(topic=>topic.title)).toEqual(['Counting','Shapes']);expect(options.published).toBeGreaterThanOrEqual(3);
  });
  it('is only for reviewers',async()=>{
    await expect(searchPathLessons(pool,member,query())).rejects.toMatchObject({status:403});
  });
  it('keeps an existing lesson next to the lessons still to make',async()=>{
    const planned=[{title:'Build a shape robot',description:'Make a robot from cut-out shapes',...defaultPlannedOptions,pageCount:1,pageOne:'',pageTwoActivity:null,pageTwoIdea:''}];
    const doc={title:'Shapes everywhere',description:'Find shapes at home',subjectId:subject,ageMin:4,ageMax:8,goal:'Name everyday shapes',prerequisites:[],tags:['shapes'],revisionIds:[] as string[]};
    const path=await createPath(pool,admin,doc,planned);paths.push(path.pathId);
    const before=await getAdminPath(pool,admin,path.revisionId);
    await savePath(pool,admin,path.revisionId,{...doc,revisionIds:[revisions[0]]},before.editVersion,before.planned.map(item=>({id:item.id,title:item.title,description:item.description,...defaultPlannedOptions,pageCount:1,pageOne:'',pageTwoActivity:null,pageTwoIdea:''})));
    const after=await getAdminPath(pool,admin,path.revisionId);
    expect(after.document.revisionIds).toEqual([revisions[0]]);expect(after.lessons?.map(item=>item.title)).toEqual(['Circles all around']);expect(after.planned.map(item=>item.title)).toEqual(['Build a shape robot']);
    // Triangle hunt is for ages 6–9 only, so it cannot join a path for ages 4–8.
    await expect(savePath(pool,admin,path.revisionId,{...doc,revisionIds:[revisions[0],revisions[1]]},after.editVersion)).rejects.toThrow(/whole age range/);
  });
});
