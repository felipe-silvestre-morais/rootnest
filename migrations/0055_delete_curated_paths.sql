-- Deleting a Entrello path (Spec 12, 6 November 2026): a path that was published stays for the families using it but is
-- marked removed. The path workshop leaves removed paths out for moderators too. Otherwise as 0047.
CREATE OR REPLACE FUNCTION workshop_paths(search text,state text,subject_id text,age integer,size text,needs text,made text,sort text,page_size integer,page_offset integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp SET pg_trgm.word_similarity_threshold=0.5 AS $$
DECLARE
  q text=left(lower(btrim(coalesce(search,''))),100);
  words text[]=(SELECT coalesce(array_agg(w),'{}') FROM (SELECT w FROM regexp_split_to_table(q,'\s+') w WHERE w<>'' LIMIT 5) x);
  patterns text[]=(SELECT coalesce(array_agg('%'||replace(replace(replace(w,'\','\\'),'%','\%'),'_','\_')||'%'),'{}') FROM unnest(words) w);
  filters text=CASE WHEN app_is_admin() THEN 'p.removed_at IS NULL' ELSE 'p.kind=''curated'' AND p.removed_at IS NULL' END;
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
  filters=filters||CASE made WHEN 'entrello' THEN ' AND p.kind=''curated''' WHEN 'parent' THEN ' AND p.kind=''parent''' ELSE '' END;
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
GRANT EXECUTE ON FUNCTION workshop_paths(text,text,text,integer,text,text,text,text,integer,integer) TO entrello_content;

-- How many families saved or planned a path, for the delete dialog. Their rows are private, so only an administrator gets a number.
CREATE FUNCTION path_family_count(target uuid) RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT CASE WHEN app_is_admin() THEN ((SELECT count(*) FROM saved_path WHERE path_id=target)+(SELECT count(*) FROM curriculum_entry WHERE path_id=target))::integer END
$$;
REVOKE ALL ON FUNCTION path_family_count(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION path_family_count(uuid) TO entrello_content;
