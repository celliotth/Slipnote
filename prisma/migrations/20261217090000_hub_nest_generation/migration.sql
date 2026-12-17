-- Doorbell sign-in: a counter that changes with every save or disconnect of the connection.
ALTER TABLE "HubNest" ADD COLUMN "generation" INTEGER NOT NULL DEFAULT 0;
