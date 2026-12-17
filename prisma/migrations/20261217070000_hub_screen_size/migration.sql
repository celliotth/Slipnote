-- Each screen's size as it last reported it, so the settings preview can draw the main screen at its size.
ALTER TABLE "HubDisplay" ADD COLUMN "screenW" INTEGER;
ALTER TABLE "HubDisplay" ADD COLUMN "screenH" INTEGER;
