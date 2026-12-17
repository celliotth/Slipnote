-- One screen can be the main one: its settings are the household's TV hub settings.
ALTER TABLE "HubDisplay" ADD COLUMN "isMain" BOOLEAN NOT NULL DEFAULT false;
