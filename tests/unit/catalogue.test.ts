import {describe,expect,it} from 'vitest';
import {catalogueHref,lessonPath,noFilters,parseCatalogueFilters,parseLessonSlug,slugify} from '@/features/catalogue/filters';

describe('catalogue filters',()=>{
  it('keeps the learning paths view across choices',()=>{
    const paths=parseCatalogueFilters({view:'paths',age:'6'});
    expect(paths.view).toBe('paths');expect(parseCatalogueFilters({view:'other'}).view).toBe('all');
    expect(catalogueHref(paths,{subject:'maths'})).toBe('/explore?view=paths&age=6&subject=maths#lessons');
    expect(catalogueHref(paths,{view:'lessons'},'')).toBe('/explore?view=lessons&age=6');
    expect(catalogueHref(paths,{view:'all'},'')).toBe('/explore?age=6');
  });
  it('opens All by default, and Lessons for a lesson-only choice',()=>{
    expect(parseCatalogueFilters({}).view).toBe('all');expect(parseCatalogueFilters({type:'puzzle'}).view).toBe('lessons');
    expect(parseCatalogueFilters({type:'puzzle',view:'all'}).view).toBe('all');
    expect(catalogueHref({...noFilters,view:'all'},{type:'puzzle'},'')).toBe('/explore?view=all&type=puzzle');
  });
  it('reads every choice and ignores unknown or malformed values',()=>{
    expect(parseCatalogueFilters({age:'7',subject:'Maths',topic:'shapes',time:'short',type:'puzzle',difficulty:'developing',q:'  circles\u0000 and  squares ',page:'2'}))
      .toEqual({age:7,subject:'maths',topic:'shapes',time:'short',type:'puzzle',difficulty:'developing',from:null,tag:null,q:'circles and squares',page:2,view:'lessons'});
    expect(parseCatalogueFilters({age:'2',subject:'<script>',topic:'x',time:'forever',type:'video',difficulty:'hard',page:'99'})).toEqual(noFilters);
    expect(parseCatalogueFilters({age:['13','3']}).age).toBe(13);
    expect(parseCatalogueFilters({topic:'shapes'}).topic).toBeNull();
    expect(parseCatalogueFilters({q:'x'.repeat(300)}).q).toHaveLength(100);
  });
  it('builds links that keep other choices, reset paging and drop a stale topic',()=>{
    const current={...noFilters,age:5,subject:'maths',topic:'shapes',q:'circle',page:3,view:'lessons' as const};
    expect(catalogueHref(current,{time:'short'})).toBe('/explore?q=circle&age=5&subject=maths&topic=shapes&time=short#lessons');
    expect(catalogueHref(current,{subject:'art'})).toBe('/explore?view=lessons&q=circle&age=5&subject=art#lessons');
    expect(catalogueHref(current,{age:null,q:''},'')).toBe('/explore?subject=maths&topic=shapes');
    expect(catalogueHref(noFilters)).toBe('/explore#lessons');
  });
  it('gives lessons stable readable addresses',()=>{
    const id='3f0f6a52-7f8e-4f53-9d6b-1a2b3c4d5e6f';
    expect(slugify('Café & “Crème” — 1/2 fractions!')).toBe('cafe-creme-1-2-fractions');
    expect(lessonPath('Our big world',id)).toBe(`/lessons/our-big-world-${id}`);
    expect(parseLessonSlug(`our-big-world-${id}`)).toEqual({lessonId:id,titleSlug:'our-big-world'});
    expect(parseLessonSlug('a-little-shape-hunt')).toBeNull();
  });
});
