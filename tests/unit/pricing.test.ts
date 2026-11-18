import {describe,expect,it} from 'vitest';
import {formatPrice,plans} from '@/config/plans';
describe('pricing',()=>{
  it('formats euro prices without trailing zero cents',()=>{
    expect(formatPrice(6.99)).toBe('€6.99');
    expect(formatPrice(59)).toBe('€59');
    expect(formatPrice(0)).toBe('€0');
  });
  it('keeps the owner-approved prices',()=>{
    expect(plans.premium).toMatchObject({month:6.99,year:59,currency:'EUR'});
    expect(plans.creator).toMatchObject({month:19.99,credits:15,available:false});
  });
});
