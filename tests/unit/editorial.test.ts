import {describe,expect,it} from 'vitest';
import {checklistItems,reasonText,validateChecklist,validateSource} from '@/features/editorial/checklist';

const all=Object.fromEntries(checklistItems.map(item=>[item.key,true]));
describe('editorial checklist',()=>{
  it('requires every item, plus the AI check for AI drafts',()=>{
    expect(validateChecklist(all,false,true)).toMatchObject({facts:true,noSourcesNeeded:false});
    expect(()=>validateChecklist({...all,rights:false},false,true)).toThrow(/1 left/);
    expect(()=>validateChecklist(all,true,true)).toThrow(/1 left/);
    expect(validateChecklist({...all,aiChecked:true},true,true).aiChecked).toBe(true);
  });
  it('needs a source or an explicit no-claims confirmation, ignoring unknown keys',()=>{
    expect(()=>validateChecklist(all,false,false)).toThrow(/source/);
    const result=validateChecklist({...all,noSourcesNeeded:true,sneaky:true},false,false);
    expect(result.noSourcesNeeded).toBe(true);expect(result).not.toHaveProperty('sneaky');
    expect(()=>validateChecklist({...all,facts:'yes'},false,true)).toThrow();
  });
  it('validates sources and reasons',()=>{
    expect(validateSource({title:' Atlas ',url:'https://example.org/atlas'})).toEqual({title:'Atlas',url:'https://example.org/atlas',note:''});
    expect(()=>validateSource({title:'Atlas',url:'javascript:alert(1)'})).toThrow(/https/);
    expect(()=>validateSource({title:''})).toThrow();
    expect(()=>reasonText('ok')).toThrow();expect(reasonText('',false)).toBe('');
  });
});
