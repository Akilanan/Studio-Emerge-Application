-- PIN-based login: add a hashed PIN; password is no longer used to authenticate.
ALTER TABLE "users" ADD COLUMN "pinHash" TEXT;
ALTER TABLE "users" ALTER COLUMN "passwordHash" DROP NOT NULL;
