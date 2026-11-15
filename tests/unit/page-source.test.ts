import {describe,expect,it} from 'vitest';
import {aiToolName,aiTools,pageRights} from '@/features/authoring/page-source';

describe('page source',()=>{
  it('turns each answer into the stored origin, licence and rights',()=>{
    expect(pageRights('own','','Public domain')).toMatchObject({origin:'human',licence:'Original work'});
    expect(pageRights('ai',' Midjourney ','Public domain')).toEqual({origin:'ai',licence:'AI-generated',rights:'Made with Midjourney'});
    expect(pageRights('permission','Ana Lima','Public domain')).toEqual({origin:'licensed',licence:'Used with permission',rights:'Used with permission from Ana Lima'});
    expect(pageRights('free','A. Painter, https://example.org/map','CC BY')).toEqual({origin:'licensed',licence:'CC BY',rights:'CC BY. Source: A. Painter, https://example.org/map'});
  });
  it('names the chosen AI tool, or the one typed for another tool',()=>{
    expect(aiTools[0]).toBe('ChatGPT');
    expect(aiToolName('Midjourney','ignored')).toBe('Midjourney');
    expect(aiToolName('other','  Krea ')).toBe('Krea');
    expect(aiToolName('other','   ')).toBe('');
    expect(pageRights('ai',aiToolName('ChatGPT',''),'Public domain').rights).toBe('Made with ChatGPT');
  });
});
