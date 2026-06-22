-- Phase 2: username-based login + 3-role model (ADMIN / SENIOR / JUNIOR).
-- The old email logins are removed here; the seed recreates admin/senior/junior.
-- Audit FKs (rubric.createdBy, evaluation.createdBy/updatedBy, employee.userId) are ON DELETE SET NULL.

-- 1) Remove all existing users (old email/role logins). Empties the table so the enum swap is safe.
DELETE FROM "users";

-- 2) Swap the Role enum ADMIN/MANAGER/REVIEWER/DETAILER -> ADMIN/SENIOR/JUNIOR (table is now empty).
ALTER TYPE "Role" RENAME TO "Role_old";
CREATE TYPE "Role" AS ENUM ('ADMIN', 'SENIOR', 'JUNIOR');
ALTER TABLE "users" ALTER COLUMN "role" TYPE "Role" USING ("role"::text::"Role");
DROP TYPE "Role_old";

-- 3) Add username (unique login identity); demote email to an optional non-login profile field.
ALTER TABLE "users" ADD COLUMN "username" TEXT NOT NULL;
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");
DROP INDEX IF EXISTS "users_email_key";
ALTER TABLE "users" ALTER COLUMN "email" DROP NOT NULL;
