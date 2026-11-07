-- Admins choose the text and image models and the image quality on the AI pilot page. Null uses the deployment default.
ALTER TABLE ai_pilot_control ADD COLUMN text_model text CHECK(char_length(text_model)<=100),
  ADD COLUMN image_model text CHECK(char_length(image_model)<=100),
  ADD COLUMN image_quality text CHECK(image_quality IN ('low','medium','high'));

-- Each request keeps the models it was made with, so analytics can compare them. Null where the request does not use one.
ALTER TABLE generation_request ADD COLUMN text_model text CHECK(char_length(text_model)<=100),
  ADD COLUMN image_model text CHECK(char_length(image_model)<=100),
  ADD COLUMN image_quality text CHECK(image_quality IN ('low','medium','high'));

-- Earlier requests: take the models from the calls they made.
UPDATE generation_request g SET
  text_model=(SELECT a.model FROM generation_attempt a WHERE a.request_id=g.id AND a.stage IN ('plan','lesson_details','path_outline') ORDER BY a.seq LIMIT 1),
  image_model=(SELECT a.model FROM generation_attempt a WHERE a.request_id=g.id AND a.stage IN ('page_image','page_edit','cover_image') ORDER BY a.seq LIMIT 1),
  image_quality=(SELECT a.parameters->>'quality' FROM generation_attempt a WHERE a.request_id=g.id AND a.stage IN ('page_image','page_edit','cover_image') AND a.parameters->>'quality' IN ('low','medium','high') ORDER BY a.seq LIMIT 1);

CREATE INDEX generation_request_text_model ON generation_request(text_model) WHERE text_model IS NOT NULL;
CREATE INDEX generation_request_image_model ON generation_request(image_model) WHERE image_model IS NOT NULL;
