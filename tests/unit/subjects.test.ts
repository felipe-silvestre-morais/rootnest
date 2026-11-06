import {describe,expect,it} from 'vitest';
import {artFor,artKeys,illustrationKey} from '@/features/subjects/illustrations';
import {shortNote,subjectName} from '@/features/subjects/suggestions';

describe('subject illustrations',()=>{
  it('uses the chosen illustration, then one named like the subject, then the general one',()=>{
    expect(artFor('Astronomy club','astronomy')).toBe('Astronomy');
    expect(artFor('Maths','maths')).toBe('Maths');expect(artFor('Science',null)).toBe('Science');
    expect(artFor('Knitting','knitting')).toBe('all');expect(artFor('Cooking')).toBe('Cooking');
  });
  it('accepts only illustrations from the library',()=>{
    expect(artKeys).toHaveLength(21);expect(artFor("Writing")).toBe("Writing");expect(illustrationKey('wellbeing')).toBe('Wellbeing');
    expect(()=>illustrationKey('rocket')).toThrow();expect(()=>illustrationKey(3)).toThrow();
  });
});
describe('subject names and notes',()=>{
  it('tidies names and refuses odd input',()=>{
    expect(subjectName('  Food   and cooking ')).toBe('Food and cooking');
    for(const value of ['x','<script>','a'.repeat(61),42])expect(()=>subjectName(value)).toThrow();
    expect(shortNote(' Stars ')).toBe('Stars');expect(()=>shortNote('x'.repeat(501))).toThrow();
  });
});
