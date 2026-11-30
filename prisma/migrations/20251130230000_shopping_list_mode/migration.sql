-- CreateEnum
CREATE TYPE "TodoListKind" AS ENUM ('STANDARD', 'SHOPPING');

-- AlterTable
ALTER TABLE "TodoList" ADD COLUMN     "kind" "TodoListKind" NOT NULL DEFAULT 'STANDARD';
ALTER TABLE "TodoItem" ADD COLUMN     "shoppingAisle" TEXT;

-- CreateIndex
CREATE INDEX "TodoList_householdId_kind_idx" ON "TodoList"("householdId", "kind");