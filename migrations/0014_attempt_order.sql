-- Trace order must not depend on clock resolution: consecutive calls can share a timestamp.
ALTER TABLE generation_attempt ADD COLUMN seq bigint GENERATED ALWAYS AS IDENTITY;
CREATE INDEX generation_attempt_request_seq ON generation_attempt(request_id,seq);
