-- Occasion themes (14 November 2026): an administrator switches seasonal decorations, such as Christmas, on or off for
-- the whole site. One row holds the choice. The app only shows themes it knows (src/features/occasions/registry.ts), so
-- the column checks the shape of the name rather than a fixed list, and adding a theme needs no migration.
CREATE TABLE site_occasion (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  occasion text NOT NULL DEFAULT 'none' CHECK(occasion ~ '^[a-z][a-z0-9-]{0,39}$'),
  updated_by text REFERENCES auth_user(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO site_occasion DEFAULT VALUES;
ALTER TABLE site_occasion ENABLE ROW LEVEL SECURITY;
-- Every visitor's page reads the choice; only administrators change it. The single row is never added or removed.
CREATE POLICY site_occasion_read ON site_occasion FOR SELECT TO rootnest_content USING(true);
CREATE POLICY site_occasion_change ON site_occasion FOR UPDATE TO rootnest_content USING(app_is_admin()) WITH CHECK(app_is_admin());
GRANT SELECT,UPDATE(occasion,updated_by,updated_at) ON site_occasion TO rootnest_content;
