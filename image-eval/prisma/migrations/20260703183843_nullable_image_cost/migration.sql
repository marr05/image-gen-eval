-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Sample" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "runId" TEXT NOT NULL,
    "imageUrl" TEXT NOT NULL,
    "seed" INTEGER,
    "imageLatencyMs" INTEGER NOT NULL,
    "imageCostUsd" REAL,
    "dimensionScores" TEXT NOT NULL,
    "customCheckResults" TEXT NOT NULL,
    "judgeRationale" TEXT NOT NULL,
    "compositeScore" REAL NOT NULL,
    "judgeCostUsd" REAL NOT NULL,
    "judgeLatencyMs" INTEGER NOT NULL,
    CONSTRAINT "Sample_runId_fkey" FOREIGN KEY ("runId") REFERENCES "Run" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Sample" ("compositeScore", "customCheckResults", "dimensionScores", "id", "imageCostUsd", "imageLatencyMs", "imageUrl", "judgeCostUsd", "judgeLatencyMs", "judgeRationale", "runId", "seed") SELECT "compositeScore", "customCheckResults", "dimensionScores", "id", "imageCostUsd", "imageLatencyMs", "imageUrl", "judgeCostUsd", "judgeLatencyMs", "judgeRationale", "runId", "seed" FROM "Sample";
DROP TABLE "Sample";
ALTER TABLE "new_Sample" RENAME TO "Sample";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
