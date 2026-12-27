-- CreateTable
CREATE TABLE "InvCounter" (
    "key" TEXT NOT NULL,
    "value" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "InvCounter_pkey" PRIMARY KEY ("key")
);
