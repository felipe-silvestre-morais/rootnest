import type {Pool} from 'pg';
import {withContentActor} from '../db/content-context';

// Beta targets: every age has enough to choose from, and the youngest learn through play.
export const coverageTargets={lessonsPerAge:5,pathsPerAge:1,lessonsPerSubject:3,playBasedEarlyYears:4};
export type Coverage={ages:{age:number;lessons:number;paths:number}[];subjects:{id:string;name:string;lessons:number;paths:number}[];playBasedEarlyYears:number;lessons:number;paths:number};

// Counts what an anonymous visitor can see, exactly as Explore and Paths do.
export async function catalogueCoverage(pool:Pool):Promise<Coverage>{
  return withContentActor(pool,null,async client=>{
    const lessons=`SELECT DISTINCT ON(r.lesson_id) r.* FROM lesson_revision r WHERE r.status='approved' AND r.visibility='public' ORDER BY r.lesson_id,r.revision_number DESC`;
    const paths=`SELECT DISTINCT ON(r.path_id) r.* FROM path_revision r WHERE r.status='approved' AND r.visibility='public' AND path_is_curated(r.path_id) AND can_read_path_revision(r.id) ORDER BY r.path_id,r.revision_number DESC`;
    const ages=(await client.query(`SELECT a.age,(SELECT count(*)::int FROM (${lessons}) l WHERE a.age BETWEEN l.age_min AND l.age_max) AS lessons,
      (SELECT count(*)::int FROM (${paths}) p WHERE a.age BETWEEN p.age_min AND p.age_max) AS paths FROM generate_series(3,13) AS a(age) ORDER BY a.age`)).rows;
    const subjects=(await client.query(`SELECT s.id,s.name,(SELECT count(*)::int FROM (${lessons}) l JOIN lesson x ON x.id=l.lesson_id JOIN topic t ON t.id=x.primary_topic_id WHERE t.subject_id=s.id) AS lessons,
      (SELECT count(*)::int FROM (${paths}) p JOIN learning_path x ON x.id=p.path_id WHERE x.subject_id=s.id) AS paths FROM subject s ORDER BY s.name`)).rows;
    const totals=(await client.query(`SELECT (SELECT count(*)::int FROM (${lessons}) l) AS lessons,(SELECT count(*)::int FROM (${paths}) p) AS paths,
      (SELECT count(*)::int FROM (${lessons}) l WHERE l.age_min<=5 AND l.activity_type IN ('hands-on','colouring')) AS play`)).rows[0];
    return {ages,subjects,playBasedEarlyYears:totals.play,lessons:totals.lessons,paths:totals.paths};
  });
}
export function coverageGaps(coverage:Coverage){
  const gaps:string[]=[];
  for(const age of coverage.ages){
    if(age.lessons<coverageTargets.lessonsPerAge)gaps.push(`Age ${age.age} has ${age.lessons} lessons (target ${coverageTargets.lessonsPerAge}).`);
    if(age.paths<coverageTargets.pathsPerAge)gaps.push(`Age ${age.age} has no learning path.`);
  }
  // A subject with no lessons yet is newly added and hidden from parents, so it is not a gap.
  for(const subject of coverage.subjects)if(subject.lessons>0&&subject.lessons<coverageTargets.lessonsPerSubject)gaps.push(`${subject.name} has ${subject.lessons} lessons (target ${coverageTargets.lessonsPerSubject}).`);
  if(coverage.playBasedEarlyYears<coverageTargets.playBasedEarlyYears)gaps.push(`Only ${coverage.playBasedEarlyYears} play-based lessons for ages 3–5 (target ${coverageTargets.playBasedEarlyYears}).`);
  return gaps;
}
