-- Drop the legacy PIN login. Authentication is now username + password only;
-- the demo role+PIN accounts are gone and admins provision each person's login.
ALTER TABLE "users" DROP COLUMN IF EXISTS "pinHash";
