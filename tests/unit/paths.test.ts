import {expect,it} from 'vitest';
import {validatePath} from '@/features/paths/document';
const doc={title:'A world of shapes',description:'Discover shapes together',subjectId:'maths',ageMin:3,ageMax:13,goal:'Notice shapes around you',prerequisites:[],revisionIds:['00000000-0000-4000-8000-000000000001']};
it('validates full-age-range paths and rejects duplicates, invalid ages and unbounded data',()=>{
  expect(validatePath(doc)).toEqual({...doc,tags:[]});
  for(const change of [{ageMin:2},{ageMax:14},{ageMin:12,ageMax:3},{revisionIds:[]},{revisionIds:Array(31).fill(doc.revisionIds[0])},{revisionIds:[...doc.revisionIds,...doc.revisionIds]},{goal:''},{ownerId:'someone'}])expect(()=>validatePath({...doc,...change})).toThrow();
});
it('accepts a path premium flag only as true or false',()=>{
  expect(validatePath({...doc,premium:true}).premium).toBe(true);
  expect(validatePath(doc).premium).toBeUndefined();
  expect(()=>validatePath({...doc,premium:1})).toThrow(/free or premium/);
});
