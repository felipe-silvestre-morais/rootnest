-- Contribution terms entrello-contribution-2026-11 (15 November 2026): parents keep the copyright in lessons they make and
-- give Entrello a perpetual licence, instead of transferring all rights on publication. Agreements already accepted
-- under 2026-10 stay as the fixed record of that transfer, so both versions are valid.
ALTER TABLE contribution_agreement DROP CONSTRAINT contribution_agreement_terms_version_check;
ALTER TABLE contribution_agreement ADD CONSTRAINT contribution_agreement_terms_version_check
  CHECK(terms_version IN ('entrello-contribution-2026-10','entrello-contribution-2026-11'));
COMMENT ON COLUMN contribution_agreement.rights_transfer IS
  'Accepted the rights clause of terms_version: all rights pass to Entrello on publication (2026-10); a perpetual licence to Entrello, the parent keeping copyright (2026-11).';
