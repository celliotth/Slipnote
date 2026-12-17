-- Security camera tile on the TV hub: a still picture from a camera on the home network.
ALTER TABLE "HubSettings" ADD COLUMN "securityCamEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "HubSettings" ADD COLUMN "securityCamName" TEXT NOT NULL DEFAULT 'Security camera';
ALTER TABLE "HubSettings" ADD COLUMN "securityCamUrl" TEXT NOT NULL DEFAULT '';
ALTER TABLE "HubSettings" ADD COLUMN "securityCamUser" TEXT NOT NULL DEFAULT '';
ALTER TABLE "HubSettings" ADD COLUMN "securityCamSecretCiphertext" TEXT NOT NULL DEFAULT '';
