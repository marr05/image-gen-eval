-- CreateTable
CREATE TABLE "Settings" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT DEFAULT 1,
    "imageModel" TEXT NOT NULL DEFAULT 'gpt-image-1',
    "defaultN" INTEGER NOT NULL DEFAULT 5,
    "rubricWeights" TEXT NOT NULL DEFAULT '{"prompt_adherence":0.4,"visual_quality":0.3,"coherence":0.3}'
);

-- CreateTable
CREATE TABLE "Prompt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "baselineVersionId" TEXT
);

-- CreateTable
CREATE TABLE "PromptVersion" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "promptId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "params" TEXT NOT NULL,
    "customChecks" TEXT NOT NULL,
    "rubricWeights" TEXT NOT NULL,
    "isBaseline" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PromptVersion_promptId_fkey" FOREIGN KEY ("promptId") REFERENCES "Prompt" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Run" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "versionId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "sampleCount" INTEGER NOT NULL,
    "heartbeatAt" DATETIME,
    "error" TEXT,
    "meanScore" REAL,
    "ciLower" REAL,
    "ciUpper" REAL,
    "verdict" TEXT,
    "verdictMeanDiff" REAL,
    "verdictCiLower" REAL,
    "verdictCiUpper" REAL,
    "customCheckDelta" TEXT,
    "totalCostUsd" REAL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" DATETIME,
    CONSTRAINT "Run_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "PromptVersion" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Sample" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "runId" TEXT NOT NULL,
    "imageUrl" TEXT NOT NULL,
    "seed" INTEGER,
    "imageLatencyMs" INTEGER NOT NULL,
    "imageCostUsd" REAL NOT NULL,
    "dimensionScores" TEXT NOT NULL,
    "customCheckResults" TEXT NOT NULL,
    "judgeRationale" TEXT NOT NULL,
    "compositeScore" REAL NOT NULL,
    "judgeCostUsd" REAL NOT NULL,
    "judgeLatencyMs" INTEGER NOT NULL,
    CONSTRAINT "Sample_runId_fkey" FOREIGN KEY ("runId") REFERENCES "Run" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
