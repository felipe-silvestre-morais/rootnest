import {describe,expect,it} from 'vitest';
import {lockedFor} from '@/features/premium/locks';
describe('lockedFor',()=>{
  it('locks Premium items only for viewers without Premium',()=>{
    expect(lockedFor({premium:true},false)).toBe(true);
    expect(lockedFor({premium:true},true)).toBe(false);
    expect(lockedFor({premium:false},false)).toBe(false);
    expect(lockedFor({premium:undefined},false)).toBe(false);
  });
});
