-- CreateTable
CREATE TABLE "ItemCatalogLink" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'proposed',
    "method" TEXT NOT NULL,
    "targetKind" TEXT NOT NULL,
    "targetKey" TEXT NOT NULL,
    "providerId" TEXT,
    "packId" TEXT,
    "title" TEXT,
    "reference" TEXT,
    "imageUrl" TEXT,
    "previous" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMP(3),

    CONSTRAINT "ItemCatalogLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ItemCatalogLink_status_createdAt_idx" ON "ItemCatalogLink"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ItemCatalogLink_itemId_targetKey_key" ON "ItemCatalogLink"("itemId", "targetKey");

-- AddForeignKey
ALTER TABLE "ItemCatalogLink" ADD CONSTRAINT "ItemCatalogLink_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE CASCADE ON UPDATE CASCADE;
