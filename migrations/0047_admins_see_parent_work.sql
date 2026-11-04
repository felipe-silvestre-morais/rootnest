-- Administrators can see and change everything parents make (owner's decision, 4 November 2026):
-- their lessons, including drafts not yet submitted, and their learning paths, including private ones.
-- Moderators keep the earlier limits: a parent's lesson once submitted, a parent's path once shared.
-- Sharing a parent's path stays the parent's own choice; an administrator can stop sharing it.

-- Lessons: reviewer_can_see_revision also covers each lesson's pages, files and editorial history.
CREATE OR REPLACE FUNCTION reviewer_can_see_revision(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT app_can_review() AND EXISTS(SELECT FROM lesson_revision r JOIN lesson l ON l.id=r.lesson_id WHERE r.id=target AND (app_is_admin() OR NOT l.contributed OR r.status<>'draft' OR r.approved_at IS NOT NULL))
$$;
-- Media: an administrator sees and reuses any ready file. Saving a lesson re-links its pages' files,
-- and without this a parent's files would vanish from view between unlinking and linking again.
CREATE OR REPLACE FUNCTION reviewer_can_see_asset(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT app_is_admin() OR (app_can_review() AND (EXISTS(SELECT FROM media_asset m JOIN app_profile p ON p.user_id=m.owner_id WHERE m.id=target AND p.role IN ('moderator','admin'))
  OR EXISTS(SELECT FROM revision_asset a WHERE a.asset_id=target AND reviewer_can_see_revision(a.revision_id))))
$$;
CREATE OR REPLACE FUNCTION can_use_asset(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM media_asset WHERE id=target AND state='ready' AND (owner_id=app_actor() OR app_is_admin() OR (app_can_review() AND (asset_is_public(id) OR reviewer_can_see_asset(id)))))
$$;
-- An administrator may put any lesson in a path; publishing still needs every lesson published.
CREATE OR REPLACE FUNCTION can_reuse_lesson_revision(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM lesson_revision r WHERE r.id=target AND (owns_lesson(r.lesson_id) OR app_is_admin() OR (r.visibility='public' AND r.status='approved')))
$$;

-- Paths.
CREATE OR REPLACE FUNCTION can_read_path_revision(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM path_revision r WHERE r.id=target AND (owns_path(r.path_id) OR app_is_admin() OR (app_can_review() AND path_is_curated(r.path_id)) OR saved_path_access(id) OR (r.visibility='public' AND r.status='approved' AND NOT EXISTS(
 SELECT FROM path_item i JOIN lesson_revision l ON l.id=i.lesson_revision_id WHERE i.path_revision_id=r.id AND (l.status<>'approved' OR l.visibility<>'public')))))
$$;
CREATE OR REPLACE FUNCTION can_read_path(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT owns_path(target) OR app_is_admin() OR (app_can_review() AND path_is_curated(target)) OR EXISTS(SELECT FROM path_revision WHERE path_id=target AND can_read_path_revision(id))
$$;
CREATE OR REPLACE FUNCTION can_edit_path_revision(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM path_revision WHERE id=target AND (owns_path(path_id) OR app_is_admin() OR (app_can_review() AND path_is_curated(path_id))))
$$;
DROP POLICY path_read ON learning_path;
CREATE POLICY path_read ON learning_path FOR SELECT TO rootnest_content USING(owner_id=app_actor() OR app_is_admin() OR (app_can_review() AND kind='curated') OR can_read_path(id));
DROP POLICY path_update ON learning_path;
CREATE POLICY path_update ON learning_path FOR UPDATE TO rootnest_content USING(owns_path(id) OR app_is_admin() OR (app_can_review() AND kind='curated')) WITH CHECK(owner_id=app_actor() OR app_is_admin() OR (app_can_review() AND kind='curated'));
DROP POLICY path_revision_write ON path_revision;
CREATE POLICY path_revision_write ON path_revision FOR ALL TO rootnest_content
 USING(owns_path(path_id) OR app_is_admin() OR (app_can_review() AND (path_is_curated(path_id) OR approved_at IS NOT NULL)))
 WITH CHECK(owns_path(path_id) OR app_is_admin() OR (app_can_review() AND (path_is_curated(path_id) OR approved_at IS NOT NULL)));
-- A live edit (0045) is now open to an administrator on any path, and to a parent on their own.
CREATE OR REPLACE FUNCTION live_path_edit(target uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT coalesce(current_setting('rootnest.live_path_edit',true),'')='on' AND (app_is_admin() OR owns_path(target))
$$;
-- Administrators log their changes to a parent's path too.
DROP POLICY path_change_read ON path_change;
CREATE POLICY path_change_read ON path_change FOR SELECT TO rootnest_content USING(app_can_review() OR owns_path(path_id));

-- The account name of a parent, for an administrator's editor; nobody else gets it.
CREATE FUNCTION admin_account_name(target text) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT name FROM auth_user WHERE id=target AND app_is_admin()
$$;
REVOKE ALL ON FUNCTION admin_account_name(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION admin_account_name(text) TO rootnest_content;

-- Lesson Studio lists parents' unsubmitted drafts too. Same as 0044 apart from the first filter.
CREATE OR REPLACE FUNCTION studio_lessons(search text,state text,subject_id text,topic_id uuid,age integer,kind text,made text,sort text,page_size integer,page_offset integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp SET pg_trgm.word_similarity_threshold=0.5 AS $$
DECLARE
  q text=left(lower(btrim(coalesce(search,''))),100);
  words text[]=(SELECT coalesce(array_agg(w),'{}') FROM (SELECT w FROM regexp_split_to_table(q,'\s+') w WHERE w<>'' LIMIT 5) x);
  patterns text[]=(SELECT coalesce(array_agg('%'||replace(replace(replace(w,'\','\\'),'%','\%'),'_','\_')||'%'),'{}') FROM unnest(words) w);
  filters text='true';
  ordering text;
  rank text='0';
  result jsonb;
BEGIN
  IF NOT app_is_admin() THEN RAISE EXCEPTION 'Administrator access is required' USING ERRCODE='42501'; END IF;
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

-- The path workshop lists parents' paths too, for administrators (moderators still see Rootnest's only),
-- with a "made" filter (rootnest or parent) and the parent's name on each card. A path the parent
-- removed from My paths is left out. Otherwise as 0046.
DROP FUNCTION workshop_paths(text,text,text,integer,text,text,text,integer,integer);
CREATE FUNCTION workshop_paths(search text,state text,subject_id text,age integer,size text,needs text,made text,sort text,page_size integer,page_offset integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp SET pg_trgm.word_similarity_threshold=0.5 AS $$
DECLARE
  q text=left(lower(btrim(coalesce(search,''))),100);
  words text[]=(SELECT coalesce(array_agg(w),'{}') FROM (SELECT w FROM regexp_split_to_table(q,'\s+') w WHERE w<>'' LIMIT 5) x);
  patterns text[]=(SELECT coalesce(array_agg('%'||replace(replace(replace(w,'\','\\'),'%','\%'),'_','\_')||'%'),'{}') FROM unnest(words) w);
  filters text=CASE WHEN app_is_admin() THEN 'p.removed_at IS NULL' ELSE 'p.kind=''curated''' END;
  ordering text;
  rank text='0';
  result jsonb;
BEGIN
  IF NOT app_can_review() THEN RAISE EXCEPTION 'Reviewer access is required' USING ERRCODE='42501'; END IF;
  FOR i IN 1..coalesce(array_length(words,1),0) LOOP
    IF EXISTS(SELECT FROM path_revision x WHERE path_admin_text(x.title,x.description,x.goal,x.tags) LIKE patterns[i])
      OR EXISTS(SELECT FROM subject s2 WHERE lower(s2.name) LIKE patterns[i]) THEN
      filters=filters||format(' AND (path_admin_text(r.title,r.description,r.goal,r.tags) LIKE $1[%1$s] OR p.subject_id IN (SELECT s2.id FROM subject s2 WHERE lower(s2.name) LIKE $1[%1$s]))',i);
    ELSE
      filters=filters||format(' AND r.id IN (SELECT x.id FROM path_revision x WHERE $10[%1$s] <%% path_admin_text(x.title,x.description,x.goal,x.tags))',i);
    END IF;
    rank=rank||format('+(lower(r.title) LIKE $1[%s])::int',i);
  END LOOP;
  IF subject_id IS NOT NULL THEN filters=filters||' AND p.subject_id=$2'; END IF;
  IF age IS NOT NULL THEN filters=filters||' AND r.age_min<=$3 AND r.age_max>=$3'; END IF;
  filters=filters||CASE size
    WHEN 'small' THEN ' AND c.total BETWEEN 1 AND 5' WHEN 'medium' THEN ' AND c.total BETWEEN 6 AND 10' WHEN 'large' THEN ' AND c.total>=11' ELSE '' END;
  filters=filters||CASE needs
    WHEN 'planned' THEN ' AND EXISTS(SELECT FROM path_planned_lesson pl WHERE pl.path_id=p.id)'
    WHEN 'broken' THEN ' AND EXISTS(SELECT FROM path_item i JOIN lesson_revision l ON l.id=i.lesson_revision_id WHERE i.path_revision_id=r.id AND (l.status<>''approved'' OR l.visibility<>''public''))'
    ELSE '' END;
  filters=filters||CASE made WHEN 'rootnest' THEN ' AND p.kind=''curated''' WHEN 'parent' THEN ' AND p.kind=''parent''' ELSE '' END;
  ordering=CASE sort WHEN 'oldest' THEN 'm.updated_at,m.id' WHEN 'title' THEN 'lower(m.title),m.id' ELSE CASE WHEN q<>'' THEN 'm.rank DESC,' ELSE '' END||'m.updated_at DESC,m.id' END;
  EXECUTE format($sql$
    WITH matched AS MATERIALIZED (
      SELECT r.id,r.title,r.updated_at,%3$s AS rank,
        CASE WHEN w.path_id IS NOT NULL THEN CASE WHEN w.problem<>'' THEN 'problem' ELSE 'waiting' END
          WHEN r.status='draft' THEN 'draft' WHEN r.status='approved' THEN CASE WHEN r.visibility='public' THEN 'published' ELSE 'private' END ELSE r.status::text END AS state
      FROM path_revision r JOIN learning_path p ON p.id=r.path_id LEFT JOIN path_publish_request w ON w.path_id=p.id
      CROSS JOIN LATERAL (SELECT (SELECT count(*) FROM path_item i WHERE i.path_revision_id=r.id)+(SELECT count(*) FROM path_planned_lesson pl WHERE pl.path_id=p.id) AS total) c
      WHERE %2$s),
    page AS (SELECT m.*,row_number() OVER (ORDER BY %1$s) AS ord FROM matched m WHERE $9='all' OR m.state=$9 ORDER BY %1$s LIMIT $6 OFFSET $7)
    SELECT jsonb_build_object(
      'counts',(SELECT coalesce(jsonb_object_agg(state,n),'{}') FROM (SELECT state,count(*) AS n FROM matched GROUP BY state) c),
      'items',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',r.id,'pathId',r.path_id,'title',r.title,'description',left(r.description,240),'state',m.state,
          'subject',s.name,'subjectIcon',s.icon,'ageMin',r.age_min,'ageMax',r.age_max,'updatedAt',r.updated_at,'problem',coalesce(w.problem,''),
          'byParent',p.kind='parent','parentName',CASE WHEN p.kind='parent' THEN coalesce((SELECT u.name FROM auth_user u WHERE u.id=p.owner_id),'') ELSE '' END,
          'lessons',(SELECT count(*) FROM path_item i WHERE i.path_revision_id=r.id),
          'minutes',(SELECT coalesce(sum(l.minutes),0) FROM path_item i JOIN lesson_revision l ON l.id=i.lesson_revision_id WHERE i.path_revision_id=r.id),
          'planned',(SELECT count(*) FROM path_planned_lesson pl WHERE pl.path_id=r.path_id),
          'notGenerated',(SELECT count(*) FROM path_planned_lesson pl LEFT JOIN generation_request g ON g.id=pl.request_id WHERE pl.path_id=r.path_id AND g.revision_id IS NULL AND (g.id IS NULL OR g.status NOT IN ('queued','running'))),
          'inReview',(SELECT count(*) FROM path_planned_lesson pl JOIN generation_request g ON g.id=pl.request_id JOIN lesson_revision d ON d.id=g.revision_id WHERE pl.path_id=r.path_id AND d.status='pending'),
          'broken',(SELECT count(*) FROM path_item i JOIN lesson_revision l ON l.id=i.lesson_revision_id WHERE i.path_revision_id=r.id AND (l.status<>'approved' OR l.visibility<>'public')),
          'families',(SELECT count(*) FROM saved_path b WHERE b.path_id=r.path_id)+(SELECT count(*) FROM curriculum_entry e WHERE e.path_id=r.path_id),
          'ai',EXISTS(SELECT FROM generation_request g WHERE g.path_revision_id=r.id AND g.kind='path'),
          'pageAssets',(SELECT coalesce(jsonb_agg(a.asset_id ORDER BY a.position),'[]') FROM (SELECT i.position,(SELECT lp.asset_id FROM lesson_page lp WHERE lp.revision_id=i.lesson_revision_id AND lp.asset_id IS NOT NULL ORDER BY lp.page_number LIMIT 1) AS asset_id
            FROM path_item i WHERE i.path_revision_id=r.id ORDER BY i.position LIMIT 3) a WHERE a.asset_id IS NOT NULL)
        ) ORDER BY m.ord),'[]')
        FROM page m JOIN path_revision r ON r.id=m.id JOIN learning_path p ON p.id=r.path_id JOIN subject s ON s.id=p.subject_id LEFT JOIN path_publish_request w ON w.path_id=p.id))
  $sql$,ordering,filters,rank) INTO result USING patterns,subject_id,age,size,needs,least(greatest(page_size,1),100),greatest(page_offset,0),q,coalesce(state,'all'),words;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION workshop_paths(text,text,text,integer,text,text,text,text,integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION workshop_paths(text,text,text,integer,text,text,text,text,integer,integer) TO rootnest_content;
