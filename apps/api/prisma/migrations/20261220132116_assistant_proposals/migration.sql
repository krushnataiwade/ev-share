-- CreateTable
CREATE TABLE "AssistantProposal" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "input" JSONB NOT NULL,
    "dto" JSONB NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssistantProposal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AssistantProposal_userId_key" ON "AssistantProposal"("userId");

-- CreateIndex
CREATE INDEX "AssistantProposal_expiresAt_idx" ON "AssistantProposal"("expiresAt");

-- AddForeignKey
ALTER TABLE "AssistantProposal" ADD CONSTRAINT "AssistantProposal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
