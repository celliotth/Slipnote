CREATE TABLE "TodoEscalationRule" (
    "id" TEXT NOT NULL,
    "householdId" TEXT NOT NULL,
    "todoItemId" TEXT,
    "listId" TEXT,
    "localTime" TEXT NOT NULL DEFAULT '18:00',
    "doPrint" BOOLEAN NOT NULL DEFAULT true,
    "doPush" BOOLEAN NOT NULL DEFAULT true,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TodoEscalationRule_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TodoEscalationFire" (
    "id" TEXT NOT NULL,
    "ruleId" TEXT NOT NULL,
    "fireKey" TEXT NOT NULL,
    "firedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TodoEscalationFire_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TodoEscalationFire_ruleId_fireKey_key" ON "TodoEscalationFire"("ruleId", "fireKey");
CREATE INDEX "TodoEscalationRule_householdId_enabled_idx" ON "TodoEscalationRule"("householdId", "enabled");

ALTER TABLE "TodoEscalationRule" ADD CONSTRAINT "TodoEscalationRule_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TodoEscalationRule" ADD CONSTRAINT "TodoEscalationRule_todoItemId_fkey" FOREIGN KEY ("todoItemId") REFERENCES "TodoItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TodoEscalationRule" ADD CONSTRAINT "TodoEscalationRule_listId_fkey" FOREIGN KEY ("listId") REFERENCES "TodoList"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TodoEscalationFire" ADD CONSTRAINT "TodoEscalationFire_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "TodoEscalationRule"("id") ON DELETE CASCADE ON UPDATE CASCADE;