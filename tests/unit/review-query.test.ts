import {describe,expect,it} from 'vitest';
import {reviewHref,reviewQuery} from '@/features/editorial/review-query';

describe('review page address',()=>{
  it('falls back to the waiting queue, oldest first, for anything unexpected',()=>{
    expect(reviewQuery({})).toEqual({view:'waiting',q:'',subject:null,age:null,made:null,sort:'oldest',action:null,mine:false,page:1});
    expect(reviewQuery({view:'everything',age:'40',made:'robots',action:'deleted',page:'-2',subject:"x' OR 1=1"})).toMatchObject({view:'waiting',age:null,made:null,action:null,page:1,subject:null});
  });
  it('orders decided lists newest first unless asked',()=>{
    expect(reviewQuery({view:'published'}).sort).toBe('newest');
    expect(reviewQuery({view:'withdrawn',sort:'oldest'}).sort).toBe('oldest');
    expect(reviewQuery({view:'decisions',by:'me',action:'rejected'})).toMatchObject({mine:true,action:'rejected'});
  });
  it('keeps the filters in the address and leaves defaults out',()=>{
    const query=reviewQuery({q:'shapes',subject:'maths',age:'5',made:'parent',page:'3'});
    expect(reviewHref(query)).toBe('/admin/review?q=shapes&subject=maths&age=5&made=parent');
    expect(reviewHref(query,{page:'2'})).toBe('/admin/review?q=shapes&subject=maths&age=5&made=parent&page=2');
    expect(reviewHref(reviewQuery({}),{view:'published'})).toBe('/admin/review?view=published');
    expect(reviewHref(reviewQuery({view:'published'}),{view:'waiting'})).toBe('/admin/review');
    expect(reviewHref(reviewQuery({view:'decisions',by:'me'}),{by:null})).toBe('/admin/review?view=decisions');
  });
});
