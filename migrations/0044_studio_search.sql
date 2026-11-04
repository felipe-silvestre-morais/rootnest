-- Lesson Studio list: search, filters, counts per state and one page of lessons in one call.
-- Row security would check every lesson one by one, which is slow across thousands, so this
-- checks the administrator once and applies the same rule as reviewer_can_see_revision:
-- a parent's lesson is hidden until it is submitted.
-- state: all, review, draft, changes, private, published, rejected or withdrawn.
-- sort: recent, oldest or title. Every searched word (up to five) must match the title, summary,
-- tags, topic or subject as part of a word. A word that matches nothing that way is matched
-- allowing small typos instead.
CREATE FUNCTION studio_lessons(search text,state text,subject_id text,topic_id uuid,age integer,kind text,made text,sort text,page_size integer,page_offset integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp SET pg_trgm.word_similarity_threshold=0.5 AS $$
DECLARE
  q text=left(lower(btrim(coalesce(search,''))),100);
  words text[]=(SELECT coalesce(array_agg(w),'{}') FROM (SELECT w FROM regexp_split_to_table(q,'\s+') w WHERE w<>'' LIMIT 5) x);
  patterns text[]=(SELECT coalesce(array_agg('%'||replace(replace(replace(w,'\','\\'),'%','\%'),'_','\_')||'%'),'{}') FROM unnest(words) w);
  filters text='(NOT l.contributed OR r.status<>''draft'' OR r.approved_at IS NOT NULL)';
  ordering text;
  -- Lessons whose title holds more of the words come first; cheap enough to score every match.
  rank text='0';
  result jsonb;
BEGIN
  IF NOT app_is_admin() THEN RAISE EXCEPTION 'Administrator access is required' USING ERRCODE='42501'; END IF;
  -- Each word is its own lookup on the trigram index. The typo check is costly per row, so it
  -- runs only for a word with no plain match.
  FOR i IN 1..coalesce(array_length(words,1),0) LOOP
    IF EXISTS(SELECT FROM lesson_revision x WHERE lesson_admin_text(x.title,x.description,x.tags) LIKE patterns[i])
      OR EXISTS(SELECT FROM topic t2 JOIN subject s2 ON s2.id=t2.subject_id WHERE lower(t2.title) LIKE patterns[i] OR lower(s2.name) LIKE patterns[i]) THEN
      filters=filters||format(' AND r.id IN (SELECT x.id FROM lesson_revision x WHERE lesson_admin_text(x.title,x.description,x.tags) LIKE $1[%1$s]
        UNION SELECT x.id FROM lesson_revision x JOIN lesson y ON y.id=x.lesson_id WHERE y.primary_topic_id IN (SELECT t2.id FROM topic t2 JOIN subject s2 ON s2.id=t2.subject_id WHERE lower(t2.title) LIKE $1[%1$s] OR lower(s2.name) LIKE $1[%1$s]))',i);
    ELSE
      filters=filters||format(' AND r.id IN (SELECT x.id FROM lesson_revision x WHERE $11[%1$s] <%% lesson_admin_text(x.title,x.description,x.tags))',i);
    END IF;
    rank=rank||format('+(lower(r.title) LIKE $1[%s])::int',i);
  END LOOP;
  IF subject_id IS NOT NULL THEN filters=filters||' AND l.primary_topic_id IN (SELECT id FROM topic WHERE subject_id=$2)'; END IF;
  IF topic_id IS NOT NULL THEN filters=filters||' AND l.primary_topic_id=$3'; END IF;
  IF age IS NOT NULL THEN filters=filters||' AND r.age_min<=$4 AND r.age_max>=$4'; END IF;
  IF kind IS NOT NULL THEN filters=filters||' AND r.activity_type=$5'; END IF;
  -- made: ai, team (Rootnest's own) or parent (contributed).
  filters=filters||CASE made WHEN 'ai' THEN ' AND l.origin=''ai''' WHEN 'team' THEN ' AND l.origin<>''ai'' AND NOT l.contributed' WHEN 'parent' THEN ' AND l.contributed' ELSE '' END;
  ordering=CASE sort WHEN 'oldest' THEN 'm.updated_at,m.id' WHEN 'title' THEN 'lower(m.title),m.id' ELSE CASE WHEN q<>'' THEN 'm.rank DESC,' ELSE '' END||'m.updated_at DESC,m.id' END;
  EXECUTE format($sql$
    WITH matched AS MATERIALIZED (
      SELECT r.id,r.title,r.updated_at,
        %3$s AS rank,
        CASE r.status WHEN 'pending' THEN 'review' WHEN 'draft' THEN
            CASE WHEN (SELECT e.action FROM editorial_event e WHERE e.lesson_id=r.lesson_id ORDER BY e.created_at DESC LIMIT 1)='changes_requested' THEN 'changes' ELSE 'draft' END
          WHEN 'approved' THEN CASE WHEN r.visibility='public' THEN 'published' ELSE 'private' END ELSE r.status::text END AS state
      FROM lesson_revision r JOIN lesson l ON l.id=r.lesson_id WHERE %2$s),
    page AS (SELECT m.*,row_number() OVER (ORDER BY %1$s) AS ord FROM matched m WHERE $10='all' OR m.state=$10 ORDER BY %1$s LIMIT $7 OFFSET $8)
    SELECT jsonb_build_object(
      'counts',(SELECT coalesce(jsonb_object_agg(state,n),'{}') FROM (SELECT state,count(*) AS n FROM matched GROUP BY state) c),
      'items',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',r.id,'lessonId',r.lesson_id,'title',r.title,'description',left(r.description,240),'state',m.state,
          'subject',s.name,'subjectIcon',s.icon,'topic',t.title,'ageMin',r.age_min,'ageMax',r.age_max,'activityType',r.activity_type,'minutes',r.minutes,
          'origin',l.origin,'contributed',l.contributed,'updatedAt',r.updated_at,
          'pages',(SELECT count(*) FROM lesson_page p WHERE p.revision_id=r.id),
          'pageAsset',(SELECT p.asset_id FROM lesson_page p WHERE p.revision_id=r.id ORDER BY p.page_number LIMIT 1),
          'missingImages',EXISTS(SELECT FROM lesson_page p WHERE p.revision_id=r.id AND p.asset_id IS NULL),
          'paths',(SELECT count(DISTINCT pr.path_id) FROM path_item i JOIN path_revision pr ON pr.id=i.path_revision_id WHERE i.lesson_id=r.lesson_id AND pr.status='approved')
        ) ORDER BY m.ord),'[]')
        FROM page m JOIN lesson_revision r ON r.id=m.id JOIN lesson l ON l.id=r.lesson_id JOIN topic t ON t.id=l.primary_topic_id JOIN subject s ON s.id=t.subject_id))
  $sql$,ordering,filters,rank) INTO result USING patterns,subject_id,topic_id,age,kind,made,least(greatest(page_size,1),100),greatest(page_offset,0),q,coalesce(state,'all'),words;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION studio_lessons(text,text,text,uuid,integer,text,text,text,integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION studio_lessons(text,text,text,uuid,integer,text,text,text,integer,integer) TO rootnest_content;
