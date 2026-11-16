import {describe,expect,it} from 'vitest';
import {bodyCards,bodyImages,parseBody,parseInline,plainText,readingMinutes,safeHref} from '@/features/blog/format';
import {normaliseBlogDraft} from '@/server/blog/ai';

import {blogImages,blogPath,isNewPost,parseBlogSlug,readyToPublish,validateBlogDocument} from '@/features/blog/document';

const picture='3f2a9c1e-5b7d-4e8f-9a0b-1c2d3e4f5a6b',lesson='0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';

describe('blog formatting',()=>{
  it('turns simple formatting into blocks',()=>{
    const blocks=parseBody(`## New this week\n\nWe added **three** *new* lessons.\nSee [Explore](/explore).\n\n- Leaves\n- Water\n\n1. Print\n2. Teach\n\n> Small lessons.\n> Big wonder.\n\n---\n![Children planting](image:${picture} "In the garden")`);
    expect(blocks.map(block=>block.type)).toEqual(['h2','p','ul','ol','quote','hr','image']);
    expect(blocks[1]).toEqual({type:'p',inline:[{type:'text',text:'We added '},{type:'strong',children:[{type:'text',text:'three'}]},{type:'text',text:' '},{type:'em',children:[{type:'text',text:'new'}]},{type:'text',text:' lessons. See '},{type:'link',href:'/explore',children:[{type:'text',text:'Explore'}]},{type:'text',text:'.'}]});
    expect(blocks[4]).toEqual({type:'quote',inline:[{type:'text',text:'Small lessons. Big wonder.'}]});
    expect(blocks[6]).toEqual({type:'image',assetId:picture,alt:'Children planting',caption:'In the garden'});
  });
  it('never makes unsafe links, and keeps unclosed marks as typed',()=>{
    for(const href of ['javascript:alert(1)','//evil.example','data:text/html,x',' vbscript:x'])expect(safeHref(href)).toBeNull();
    expect(safeHref('https://example.org/a?b=1')).toBe('https://example.org/a?b=1');
    expect(parseInline('[click](javascript:alert(1))')).toEqual([{type:'text',text:'[click](javascript:alert(1))'}]);
    expect(parseInline('2 * 3 and **open')).toEqual([{type:'text',text:'2 * 3 and **open'}]);
    expect(parseInline('snake_case_name')).toEqual([{type:'text',text:'snake_case_name'}]);
    expect(parseBody('<script>alert(1)</script>')).toEqual([{type:'p',inline:[{type:'text',text:'<script>alert(1)</script>'}]}]);
  });
  it('lists the pictures and reading time',()=>{
    const body=`![A](image:${picture})\n\n${'word '.repeat(450)}\n\n![Again](image:${picture.toUpperCase()})`;
    expect(bodyImages(body)).toEqual([picture]);
    expect(readingMinutes(body)).toBe(2);
    expect(plainText('## Hi\n\n- one\n- two')).toBe('Hi\none two');
  });
});

describe('blog posts',()=>{
  const valid={title:' Spring lessons ',summary:'New lessons.',body:'Hello',category:'new-lessons',coverAssetId:null,items:[{kind:'lesson',id:lesson.toUpperCase()}]};
  it('accepts a post and tidies it',()=>{
    expect(validateBlogDocument(valid)).toEqual({title:'Spring lessons',summary:'New lessons.',body:'Hello',category:'new-lessons',coverAssetId:null,items:[{kind:'lesson',id:lesson}]});
  });
  it('refuses posts it cannot save',()=>{
    for(const bad of [null,[],{...valid,title:'  '},{...valid,title:'x'.repeat(141)},{...valid,category:'gossip'},{...valid,coverAssetId:'nope'},
      {...valid,items:[{kind:'lesson',id:lesson},{kind:'lesson',id:lesson}]},{...valid,items:[{kind:'video',id:lesson}]},{...valid,items:Array(13).fill({kind:'path',id:lesson})},{...valid,body:'a\u0000b'}])
      expect(()=>validateBlogDocument(bad)).toThrow();
  });
  it('says what a post still needs before publishing',()=>{
    expect(readyToPublish(validateBlogDocument({...valid,summary:''}))).toMatch(/summary/);
    expect(readyToPublish(validateBlogDocument({...valid,body:'',items:[]}))).toMatch(/Write something/);
    expect(readyToPublish(validateBlogDocument(valid))).toBeNull();
  });
  it('builds and reads stable addresses, and lists every picture once',()=>{
    expect(blogPath('Spring is here!',lesson)).toBe(`/blog/spring-is-here-${lesson}`);
    expect(parseBlogSlug(`spring-is-here-${lesson}`)).toEqual({id:lesson,titleSlug:'spring-is-here'});
    expect(parseBlogSlug('nope')).toBeNull();
    expect(blogImages({coverAssetId:picture,body:`![x](image:${picture})`})).toEqual([picture]);
  });
});

describe('cards in the text',()=>{
  const path='7c6b5a49-3827-4161-9504-a3b2c1d0e9f8';
  it('reads a card marker on its own line, and leaves one inside a sentence as words',()=>{
    const blocks=parseBody(`Start here.\n[[lesson:${lesson.toUpperCase()}]]\nThen this path:\n\n[[path:${path}]]\n\nSee [[lesson:${lesson}]] too.`);
    expect(blocks.map(block=>block.type)).toEqual(['p','card','p','card','p']);
    expect(blocks[1]).toEqual({type:'card',kind:'lesson',id:lesson});
    expect(bodyCards(`[[path:${path}]]\n\n[[lesson:${lesson}]]\n\n[[path:${path}]]`)).toEqual([{kind:'path',id:path},{kind:'lesson',id:lesson}]);
    expect(plainText(`[[path:${path}]]`)).toBe('');
  });
  it('attaches a card placed in the text, once',()=>{
    const base={title:'Cards',summary:'',category:'news',coverAssetId:null};
    expect(validateBlogDocument({...base,body:`[[path:${path}]]`,items:[{kind:'lesson',id:lesson}]}).items).toEqual([{kind:'lesson',id:lesson},{kind:'path',id:path}]);
    expect(validateBlogDocument({...base,body:`[[lesson:${lesson}]]`,items:[{kind:'lesson',id:lesson}]}).items).toHaveLength(1);
    const twelve=Array.from({length:12},(_,i)=>({kind:'lesson',id:`00000000-0000-4000-8000-${String(i).padStart(12,'0')}`}));
    expect(()=>validateBlogDocument({...base,body:`[[path:${path}]]`,items:twelve})).toThrow(/counting the cards/);
  });
});

describe('the AI writer',()=>{
  it('keeps the draft inside the blog rules',()=>{
    const draft=normaliseBlogDraft({title:'  A   lovely autumn.  ',summary:'x'.repeat(400),category:'party',
      body:`# Big heading\n\n![x](image:${picture})\n\n[[lesson:${lesson}]]\n\n[[path:7c6b5a49-3827-4161-9504-a3b2c1d0e9f8]]\n\n\n\nEnd.\u0007`},'tips',new Set([`lesson:${lesson}`]));
    expect(draft.title).toBe('A lovely autumn');
    expect(draft.summary.length).toBeLessThanOrEqual(300);
    expect(draft.category).toBe('tips');
    expect(draft.body).toBe(`## Big heading\n\n[[lesson:${lesson}]]\n\nEnd.`);
  });
  it('marks a post as new for a week',()=>{
    const now=Date.parse('2026-11-15T12:00:00Z'),post=(days:number)=>new Date(now-days*86_400_000).toISOString();
    expect(isNewPost(post(6.9),now)).toBe(true);
    expect(isNewPost(post(7.1),now)).toBe(false);
    expect(isNewPost(undefined,now)).toBe(false);
  });
});
