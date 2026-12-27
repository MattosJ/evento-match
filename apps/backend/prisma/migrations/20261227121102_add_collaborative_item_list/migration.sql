-- CreateEnum
CREATE TYPE "ItemApprovalMode" AS ENUM ('CREATOR_ONLY', 'CREATOR_OR_MAJORITY', 'MAJORITY_ONLY');

-- CreateEnum
CREATE TYPE "ItemStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "groups" ADD COLUMN     "itemApprovalMode" "ItemApprovalMode" NOT NULL DEFAULT 'CREATOR_OR_MAJORITY';

-- CreateTable
CREATE TABLE "event_items" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "quantity" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT NOT NULL,
    "isCreatorPrelist" BOOLEAN NOT NULL DEFAULT false,
    "creatorStatus" "ItemStatus" NOT NULL DEFAULT 'PENDING',
    "assignedToId" TEXT,

    CONSTRAINT "event_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "event_item_votes" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "event_item_votes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "event_items_groupId_idx" ON "event_items"("groupId");

-- CreateIndex
CREATE INDEX "event_items_assignedToId_idx" ON "event_items"("assignedToId");

-- CreateIndex
CREATE INDEX "event_item_votes_userId_idx" ON "event_item_votes"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "event_item_votes_itemId_userId_key" ON "event_item_votes"("itemId", "userId");

-- AddForeignKey
ALTER TABLE "event_items" ADD CONSTRAINT "event_items_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_items" ADD CONSTRAINT "event_items_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_items" ADD CONSTRAINT "event_items_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_item_votes" ADD CONSTRAINT "event_item_votes_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "event_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_item_votes" ADD CONSTRAINT "event_item_votes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
