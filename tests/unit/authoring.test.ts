import {describe,expect,it} from 'vitest';
import {validateLesson,emptyLesson,assetIds} from '@/features/authoring/document';
const image='00000000-0000-4000-8000-000000000002';
function document(){const doc=emptyLesson('00000000-0000-4000-8000-000000000001');doc.title='Learning together';doc.objectives=['Find a circle'];return doc;}
describe('complete image lesson pages',()=>{
  it('accepts one or two complete image pages across ages 3-13',()=>{
    const doc={...document(),ageMin:3,ageMax:13,pages:[{assetId:image,alt:'A complete circle worksheet'}]};
    expect(validateLesson(doc).pages).toEqual(doc.pages);expect(assetIds(validateLesson(doc))).toEqual([image]);
    expect(validateLesson({...doc,pages:[...doc.pages,{assetId:image,alt:'A second complete page'}]}).pages).toHaveLength(2);
  });
  it('requires an image and description, rejects blocks/orientation and limits page count',()=>{
    const doc={...document(),pages:[{assetId:image,alt:'Complete worksheet'}]};
    for(const pages of [[],Array(3).fill(doc.pages[0]),[{assetId:'',alt:'Missing image'}],[{assetId:image,alt:'Page',orientation:'portrait'}],[{orientation:'portrait',blocks:[{type:'explanation',text:'Old layout'}]}]])expect(()=>validateLesson({...doc,pages})).toThrow();
    expect(validateLesson({...doc,pages:[{assetId:image,alt:''}],objectives:[]}).pages[0].alt).toBe('');
    for(const patch of [{ageMin:2},{ageMax:14},{ageMin:10,ageMax:3},{role:'admin'}])expect(()=>validateLesson({...doc,...patch})).toThrow();
  });
  it('retains incomplete page selections for local recovery but cannot save them',()=>{
    const doc=document();expect(()=>validateLesson(doc,true)).not.toThrow();expect(()=>validateLesson(doc)).toThrow();
  });
});
describe('free or premium',()=>{
  it('accepts a premium flag only as true or false',()=>{
    const doc={...document(),pages:[{assetId:image,alt:'Complete worksheet'}]};
    expect(validateLesson({...doc,premium:true}).premium).toBe(true);
    expect(validateLesson({...doc,premium:false}).premium).toBe(false);
    expect(validateLesson(doc).premium).toBeUndefined();
    expect(()=>validateLesson({...doc,premium:'yes'})).toThrow(/free or premium/);
  });
});
