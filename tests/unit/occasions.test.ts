import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {isOccasionId,occasionFrom,occasionIds,previewFrom,showsOccasion,visibleOccasion} from '@/features/occasions/registry';

describe('occasion themes',()=>{
  it('knows Christmas and reads anything else as no theme',()=>{
    expect(occasionIds).toContain('christmas');
    expect(occasionFrom('christmas')).toBe('christmas');
    for(const value of ['none','easter','Christmas','constructor','__proto__','',null,undefined,42])expect(occasionFrom(value)).toBe('none');
    expect(isOccasionId('toString')).toBe(false);
  });
  it('fits the name check in the database, so every theme can be saved',()=>{
    const pattern=/occasion ~ '([^']+)'/.exec(readFileSync('migrations/0064_occasion_themes.sql','utf8'))![1];
    for(const id of [...occasionIds,'none'])expect(new RegExp(pattern).test(id)).toBe(true);
  });
  it('keeps the admin area plain',()=>{
    expect(showsOccasion('/admin')).toBe(false);expect(showsOccasion('/admin/occasions')).toBe(false);
    expect(showsOccasion('/')).toBe(true);expect(showsOccasion('/explore')).toBe(true);expect(showsOccasion('/administrator-help')).toBe(true);
  });
  it('reads a preview from the address',()=>{
    expect(previewFrom('?occasion=christmas')).toBe('christmas');
    expect(previewFrom('?occasion=none')).toBe('none');
    expect(previewFrom('?occasion=fireworks')).toBe('none');
    expect(previewFrom('?age=5')).toBeNull();expect(previewFrom('')).toBeNull();
  });
  it('lets a preview win over the site choice, and hiding or the admin area win over both',()=>{
    const base={site:'none' as const,preview:null,hidden:false,pathname:'/explore'};
    expect(visibleOccasion(base)).toBe('none');
    expect(visibleOccasion({...base,site:'christmas'})).toBe('christmas');
    expect(visibleOccasion({...base,preview:'christmas'})).toBe('christmas');
    expect(visibleOccasion({...base,site:'christmas',preview:'none'})).toBe('none');
    expect(visibleOccasion({...base,site:'christmas',hidden:true})).toBe('none');
    expect(visibleOccasion({...base,site:'christmas',preview:'christmas',pathname:'/admin/review'})).toBe('none');
  });
  it('moves decorations only without a reduced-motion request, and never prints them',()=>{
    const css=readFileSync('src/app/globals.css','utf8'),start=css.indexOf('/* Occasion themes'),section=css.slice(start);
    expect(start).toBeGreaterThan(0);
    const motion=section.indexOf('@media (prefers-reduced-motion: no-preference)'),print=section.indexOf('@media print');
    // Every animation in the section sits inside the no-preference block.
    for(const match of section.matchAll(/animation:/g))expect(match.index).toBeGreaterThan(motion);
    expect(section.slice(motion,section.indexOf('@media (max-width: 560px)'))).not.toMatch(/infinite/);
    expect(section.slice(print)).toMatch(/\.occasion-decor, \.occasion-toggle \{ display: none !important; \}/);
    // Decorations never change colours of the page itself: no colour tokens are redefined.
    expect(section).not.toMatch(/--(paper|ink|blue|muted|line)\s*:/);
  });
});
