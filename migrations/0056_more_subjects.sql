-- Ten more subjects, each with a few starting topics (6 November 2026). A subject an admin already created under the
-- same name is left as it is; its missing topics are still added.
INSERT INTO subject(id,name,description,icon)
SELECT v.id,v.name,v.description,v.icon FROM (VALUES
  ('language','Language','Letter sounds, rhymes, spelling and reading for meaning.','Letters'),
  ('writing','Writing','Stories, describing words, letters and little books.','Writing'),
  ('nature','Nature','Minibeasts, trees, birds, seasons and the weather outside.','Nature'),
  ('feelings','Feelings','Naming feelings, kindness, friendship and finding calm.','Wellbeing'),
  ('skills','Skills','Everyday skills: money, cooking, tidying and staying safe.','Skills'),
  ('coding','Coding','Instructions, patterns and loops, with or without a screen.','Computing'),
  ('making','Making','Build, test and improve: towers, bridges, machines and models.','Building'),
  ('languages','Languages','First words in a new language: greetings, numbers, colours and songs.','Languages'),
  ('cultures','Cultures','Festivals, homes, families and jobs around the world.','Cultures'),
  ('health','Health','Our bodies, healthy food, teeth, sleep and the five senses.','Health')
) AS v(id,name,description,icon)
WHERE NOT EXISTS (SELECT FROM subject s WHERE s.id=v.id OR lower(s.name)=lower(v.name));

INSERT INTO topic(subject_id,slug,title)
SELECT s.id,v.slug,v.title FROM (VALUES
  ('Language','letter-sounds','Letter sounds'),('Language','rhymes','Rhymes'),('Language','spelling','Spelling'),('Language','grammar','Grammar'),('Language','poetry','Poetry'),('Language','reading','Reading'),
  ('Writing','stories','Stories'),('Writing','describing-words','Describing words'),('Writing','letters-and-cards','Letters and cards'),('Writing','little-books','Little books'),('Writing','handwriting','Handwriting'),
  ('Nature','minibeasts','Minibeasts'),('Nature','trees-and-leaves','Trees and leaves'),('Nature','birds','Birds'),('Nature','seasons','Seasons'),('Nature','weather','Weather'),
  ('Feelings','naming-feelings','Naming feelings'),('Feelings','kindness','Kindness'),('Feelings','friendship','Friendship'),('Feelings','calm','Calm'),('Feelings','courage','Courage'),
  ('Skills','money','Money'),('Skills','cooking','Cooking'),('Skills','tidying','Tidying'),('Skills','road-safety','Road safety'),('Skills','gardening','Gardening'),
  ('Coding','instructions','Instructions'),('Coding','patterns-and-loops','Patterns and loops'),('Coding','unplugged','Unplugged'),('Coding','online-safety','Online safety'),
  ('Making','towers-and-bridges','Towers and bridges'),('Making','simple-machines','Simple machines'),('Making','paper-models','Paper models'),('Making','junk-modelling','Junk modelling'),
  ('Languages','greetings','Greetings'),('Languages','numbers-and-colours','Numbers and colours'),('Languages','food-and-family','Food and family'),('Languages','songs-and-games','Songs and games'),
  ('Cultures','festivals','Festivals'),('Cultures','homes','Homes'),('Cultures','families','Families'),('Cultures','jobs','Jobs'),('Cultures','food','Food'),
  ('Health','my-body','My body'),('Health','healthy-food','Healthy food'),('Health','teeth','Teeth'),('Health','sleep','Sleep'),('Health','senses','Senses')
) AS v(subject,slug,title)
JOIN subject s ON lower(s.name)=lower(v.subject)
WHERE NOT EXISTS (SELECT FROM topic t WHERE t.subject_id=s.id AND (t.slug=v.slug OR lower(t.title)=lower(v.title)));
