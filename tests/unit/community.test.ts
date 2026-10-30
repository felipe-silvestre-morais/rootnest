import {describe,expect,it} from 'vitest';
import sharp from 'sharp';
import {formatAverage,moderationNote,ratingsLabel,validateReport,validateReview} from '@/features/community/reviews';
import {validateLesson} from '@/features/authoring/document';
import {validatePath} from '@/features/paths/document';
import {countsVisit} from '@/server/beta/funnel';
import {coverageGaps,coverageTargets,type Coverage} from '@/server/beta/coverage';
import {isoMinutes,searchIndexing,siteOrigin} from '@/config/site';
import {lessons,paths,topics} from '../../scripts/catalogue/beta-catalogue';
import {placeholderAlt,placeholderPng} from '../../scripts/catalogue/placeholder-page';

const id='0b9a6a5e-7d3e-4c41-9d3c-6a1f3d2b1c00',revision='1c8b7a6f-5e4d-4c3b-8a29-1f0e9d8c7b6a';
describe('review and report validation',()=>{
  it('accepts one to five stars with an optional trimmed comment',()=>{
    expect(validateReview({kind:'lesson',id,revisionId:revision,rating:4,comment:'  Lovely  '})).toEqual({kind:'lesson',id,revisionId:revision,rating:4,comment:'Lovely'});
    expect(validateReview({kind:'path',id,revisionId:revision,rating:5}).comment).toBe('');
    for(const rating of [0,6,3.5,'4',null])expect(()=>validateReview({kind:'lesson',id,revisionId:revision,rating})).toThrow(/one to five/);
    expect(()=>validateReview({kind:'lesson',id,revisionId:revision,rating:3,comment:'x'.repeat(1001)})).toThrow(/1,000/);
    expect(()=>validateReview({kind:'child',id,revisionId:revision,rating:3})).toThrow(/lesson or learning path/);
    expect(()=>validateReview({kind:'lesson',id:'not-an-id',revisionId:revision,rating:3})).toThrow();
  });
  it('matches report categories to their target and needs details for “something else”',()=>{
    expect(validateReport({target:'lesson',id,revisionId:revision,category:'factual'})).toMatchObject({category:'factual',details:''});
    expect(validateReport({target:'review',id,category:'spam'}).revisionId).toBeNull();
    expect(()=>validateReport({target:'review',id,category:'factual'})).toThrow(/kind of problem/);
    expect(()=>validateReport({target:'lesson',id,revisionId:revision,category:'spam'})).toThrow(/kind of problem/);
    expect(()=>validateReport({target:'path',id,revisionId:revision,category:'other',details:'hm'})).toThrow(/a little about/);
    expect(()=>validateReport({target:'account',id,category:'other'})).toThrow(/what you are reporting/);
    expect(()=>moderationNote('ok',true)).toThrow(/short note/);
  });
  it('formats summaries in plain British English',()=>{
    expect(formatAverage(4)).toBe('4.0');expect(formatAverage(4.56)).toBe('4.6');
    expect(ratingsLabel(1)).toBe('1 rating');expect(ratingsLabel(1200)).toBe('1,200 ratings');
  });
});

describe('beta operations',()=>{
  it('never counts browsers that ask not to be tracked',()=>{
    expect(countsVisit(new Headers())).toBe(true);
    expect(countsVisit(new Headers({'sec-gpc':'1'}))).toBe(false);
    expect(countsVisit(new Headers({dnt:'1'}))).toBe(false);
  });
  it('indexes only an opted-in production site',()=>{
    expect(searchIndexing({APP_ENV:'development',SEARCH_INDEXING:'true'})).toBe(false);
    expect(searchIndexing({APP_ENV:'production'})).toBe(false);
    expect(searchIndexing({APP_ENV:'production',SEARCH_INDEXING:'true'})).toBe(true);
    expect(siteOrigin({APP_URL:'https://rootnest.app/'})).toBe('https://rootnest.app');
    expect(isoMinutes(25)).toBe('PT25M');
  });
  it('reports coverage gaps by age, subject and early-years play',()=>{
    const full:Coverage={ages:Array.from({length:11},(_,i)=>({age:i+3,lessons:5,paths:1})),subjects:[{id:'maths',name:'Maths',lessons:3,paths:1}],playBasedEarlyYears:4,lessons:20,paths:3};
    expect(coverageGaps(full)).toEqual([]);
    const thin={...full,ages:full.ages.map(a=>a.age===13?{...a,lessons:2,paths:0}:a),playBasedEarlyYears:1};
    expect(coverageGaps(thin)).toEqual(['Age 13 has 2 lessons (target 5).','Age 13 has no learning path.','Only 1 play-based lessons for ages 3–5 (target 4).']);
  });
});

describe('seeded beta catalogue',()=>{
  const byKey=new Map(lessons.map(lesson=>[lesson.key,lesson]));
  it('has valid, unique lessons that Lesson Studio would accept',()=>{
    expect(new Set(lessons.map(lesson=>lesson.key)).size).toBe(lessons.length);
    expect(new Set(lessons.map(lesson=>lesson.title)).size).toBe(lessons.length);
    for(const lesson of lessons){
      expect(topics[lesson.subject][lesson.topic],`${lesson.key} topic`).toBeDefined();
      expect(()=>validateLesson({title:lesson.title,description:lesson.description,topicId:id,ageMin:lesson.ages[0],ageMax:lesson.ages[1],difficulty:lesson.difficulty,minutes:lesson.minutes,activityType:lesson.type,
        objectives:lesson.objectives,prerequisites:lesson.prerequisites??[],parentGuidance:lesson.guidance,answers:lesson.answers,pages:[{assetId:id,alt:placeholderAlt(lesson.title)}]}),lesson.key).not.toThrow();
      if(lesson.source)expect(lesson.source.url,lesson.key).toMatch(/^https:\/\/\S{3,500}$/);
    }
  });
  it('has paths whose lessons all cover the path’s whole age range',()=>{
    expect(new Set(paths.map(path=>path.title)).size).toBe(paths.length);
    for(const path of paths){
      const members=path.lessons.map(key=>byKey.get(key));
      expect(members.every(Boolean),`${path.key} lessons exist`).toBe(true);
      expect(()=>validatePath({title:path.title,description:path.description,subjectId:path.subject,ageMin:path.ages[0],ageMax:path.ages[1],goal:path.goal,prerequisites:path.prerequisites,revisionIds:path.lessons.map((_,i)=>`${id.slice(0,-2)}${String(i).padStart(2,'0')}`)})).not.toThrow();
      for(const lesson of members)expect(lesson!.ages[0]<=path.ages[0]&&lesson!.ages[1]>=path.ages[1],`${lesson!.key} covers ${path.key}`).toBe(true);
    }
  });
  it('covers every age from 3 to 13 with lessons and a path, and plays with the youngest',()=>{
    for(let age=3;age<=13;age++){
      expect(lessons.filter(lesson=>lesson.ages[0]<=age&&lesson.ages[1]>=age).length,`lessons for age ${age}`).toBeGreaterThanOrEqual(coverageTargets.lessonsPerAge);
      expect(paths.some(path=>path.ages[0]<=age&&path.ages[1]>=age),`path for age ${age}`).toBe(true);
    }
    expect(lessons.filter(lesson=>lesson.ages[0]<=5&&['hands-on','colouring'].includes(lesson.type)).length).toBeGreaterThanOrEqual(coverageTargets.playBasedEarlyYears);
    for(const subject of Object.keys(topics))expect(lessons.filter(lesson=>lesson.subject===subject).length,subject).toBeGreaterThanOrEqual(coverageTargets.lessonsPerSubject);
  });
  it('uses one A4 placeholder page at print resolution',async()=>{
    const meta=await sharp(await placeholderPng()).metadata();
    expect([meta.width,meta.height]).toEqual([1240,1754]);
    expect(placeholderAlt('Shape hunt').length).toBeLessThanOrEqual(300);
  });
});

describe('explore highlights',()=>{
  it('marks favourites only at 4.7 or more from at least three parents',async()=>{
    const {isFavourite}=await import('@/features/community/reviews');
    expect(isFavourite(4.7,3)).toBe(true);expect(isFavourite(5,2)).toBe(false);expect(isFavourite(4.69,10)).toBe(false);expect(isFavourite(null,0)).toBe(false);
  });
  it('reads and keeps the made-by choice in lesson links',async()=>{
    const {catalogueHref,parseCatalogueFilters}=await import('@/features/catalogue/filters');
    expect(parseCatalogueFilters({from:'parents'}).from).toBe('parents');expect(parseCatalogueFilters({from:'aliens'}).from).toBeNull();
    expect(catalogueHref(parseCatalogueFilters({age:'6',from:'rootnest'}),{subject:'maths'})).toBe('/explore?age=6&subject=maths&from=rootnest#lessons');
  });
});
