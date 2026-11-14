import 'server-only';
import type {Pool} from 'pg';
import type {CatalogueFilters} from '@/features/catalogue/filters';
import {sharedCache} from '../cache/shared';
import {catalogueSubjects,publishedLesson,searchCatalogue,type LibraryTaste} from './service';
import {browsePaths,countPaths,publicPath,type PathFilters,type PathTaste} from '../paths/service';

// Explore as anyone sees it before their saves change the order. These are the anonymous (public-only) reads, so
// the results hold nothing private. A lesson or path that is published, changed or withdrawn shows here within
// about 30 seconds; its own page and its images are never cached and always check access again.
const options={freshMs:30_000,staleMs:90_000,maxEntries:500};
const subjects=sharedCache<Awaited<ReturnType<typeof catalogueSubjects>>>({...options,name:'subjects'});
const lessons=sharedCache<Awaited<ReturnType<typeof searchCatalogue>>>({...options,name:'explore_lessons'});
const paths=sharedCache<Awaited<ReturnType<typeof browsePaths>>>({...options,name:'explore_paths'});
const pathCounts=sharedCache<number>({...options,name:'path_counts'});

// A parent with no saves sees exactly what a visitor sees (step 4 of the Explore order has nothing to match).
const noLessonTaste=(taste:LibraryTaste|null)=>!taste||(!taste.lessonIds.length&&!taste.tags.length&&!taste.subjectIds.length);
const noPathTaste=(taste:PathTaste|null)=>!taste||(!taste.pathIds.length&&!taste.tags.length&&!taste.subjectIds.length);
// The view only picks which lists the page shows; the lessons themselves do not depend on it.
const lessonKey=(filters:CatalogueFilters)=>JSON.stringify({...filters,view:null});
const pathKey=(filters:PathFilters)=>JSON.stringify([filters.age??null,filters.subject??null,filters.from??null,filters.tag??null,filters.q??'']);

export const exploreSubjects=(pool:Pool)=>subjects.get('all',()=>catalogueSubjects(pool));
export function exploreLessons(pool:Pool,filters:CatalogueFilters,taste:LibraryTaste|null){
  return noLessonTaste(taste)?lessons.get(lessonKey(filters),()=>searchCatalogue(pool,filters,null)):searchCatalogue(pool,filters,taste);
}
export function explorePaths(pool:Pool,filters:PathFilters,taste:PathTaste|null){
  return noPathTaste(taste)?paths.get(pathKey(filters),()=>browsePaths(pool,filters,null)):browsePaths(pool,filters,taste);
}
export const explorePathCount=(pool:Pool,filters:PathFilters)=>pathCounts.get(pathKey(filters),()=>countPaths(pool,filters));
// The landing page's real lesson and path, which every visitor to "/" sees.
const landingLessons=sharedCache<Awaited<ReturnType<typeof publishedLesson>>>({...options,maxEntries:10,name:'landing'});
const landingPaths=sharedCache<Awaited<ReturnType<typeof publicPath>>>({...options,maxEntries:10,name:'landing'});
export const landingLesson=(pool:Pool,lessonId:string)=>landingLessons.get(lessonId,()=>publishedLesson(pool,lessonId));
export const landingPath=(pool:Pool,pathId:string)=>landingPaths.get(pathId,()=>publicPath(pool,pathId));
// Tests, and anything that must show a change at once in this process.
export function clearExploreCache(){for(const cache of [subjects,lessons,paths,pathCounts,landingLessons,landingPaths])cache.clear();}
