import {describe,expect,it} from 'vitest';
import {defaultPlanTitle,planKind,validateChild,validatePlanTitle} from '@/features/plans/children';
import {validatePath} from '@/features/paths/document';
import {childProfilesEnabled} from '@/config/site';

const lesson='0b9a6a5e-7d3e-4c41-9d3c-6a1f3d2b1c00';
describe('child profiles keep only a nickname, an age and a colour',()=>{
  it('accepts a tidy nickname and a learning age from 3 to 13',()=>{
    expect(validateChild({nickname:'  Mia   Rose ',age:6})).toEqual({nickname:'Mia Rose',age:6,colour:'blue'});
    expect(validateChild({nickname:'Sam',age:13,colour:'mint'}).colour).toBe('mint');
    for(const age of [2,14,6.5,'6',null])expect(()=>validateChild({nickname:'Sam',age})).toThrow(/3 to 13/);
  });
  it('refuses empty, long or contact-like nicknames and unknown colours',()=>{
    for(const nickname of ['',' ','x'.repeat(41),'Bell\u0007'])expect(()=>validateChild({nickname,age:5})).toThrow(/nickname of up to 40/);
    for(const nickname of ['mia@example.com','www.mia.example','Mia 0612345678'])expect(()=>validateChild({nickname,age:5})).toThrow(/simple nickname/);
    expect(()=>validateChild({nickname:'Mia',age:5,colour:'red'})).toThrow(/colour/);
  });
  it('names plans plainly and checks kinds',()=>{
    expect(defaultPlanTitle('Mia')).toBe('Mia’s plan');expect(validatePlanTitle('  Autumn   term ')).toBe('Autumn term');
    expect(()=>validatePlanTitle('')).toThrow(/plan name/);expect(planKind('path')).toBe('path');expect(()=>planKind('child')).toThrow();
  });
  it('is off in production until the privacy notice covers child data',()=>{
    expect(childProfilesEnabled({APP_ENV:'development'})).toBe(true);
    expect(childProfilesEnabled({APP_ENV:'production'})).toBe(false);
    expect(childProfilesEnabled({APP_ENV:'production',CHILD_PROFILES_ENABLED:'true'})).toBe(true);
  });
});
describe('parent paths',()=>{
  it('may leave the learning goal empty, while curated paths still need one',()=>{
    const doc={title:'Our walk',description:'',subjectId:'maths',ageMin:4,ageMax:6,goal:'',prerequisites:[],revisionIds:[lesson]};
    expect(validatePath(doc,false,false).goal).toBe('');expect(()=>validatePath(doc)).toThrow(/goal/);
  });
});
