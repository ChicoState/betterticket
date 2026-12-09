import { buildApp } from "./app.js";
import { createAiAnalysisProvider } from "./ai/ai-provider.js";
import { createS3AttachmentStorageFromEnvironment } from "./attachments/s3-attachment-storage.js";
import { createDatabase } from "./database/client.js";
import { PostgresAiAnalysisRepository } from "./database/postgres-ai-analysis-repository.js";
import { PostgresAuthRepository } from "./database/postgres-auth-repository.js";
import { PostgresNotificationRepository } from "./database/postgres-notification-repository.js";
import { PostgresSettingsRepository } from "./database/postgres-settings-repository.js";
import { PostgresProfileRepository } from "./database/postgres-profile-repository.js";
import { PostgresTicketRepository } from "./database/postgres-ticket-repository.js";
import { PostgresTicketUpdateRepository } from "./database/postgres-ticket-update-repository.js";

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is required to start the API");
}

const { database, close } = createDatabase(databaseUrl);
const attachmentStorage = createS3AttachmentStorageFromEnvironment();
await attachmentStorage.ensureBucket();
const app = buildApp({
  authRepository: new PostgresAuthRepository(database),
  ticketRepository: new PostgresTicketRepository(database),
  aiAnalysisRepository: new PostgresAiAnalysisRepository(database),
  aiAnalysisProvider: createAiAnalysisProvider(),
  notificationRepository: new PostgresNotificationRepository(database),
  settingsRepository: new PostgresSettingsRepository(database),
  profileRepository: new PostgresProfileRepository(database),
  updateRepository: new PostgresTicketUpdateRepository(database),
  attachmentStorage
});

app.addHook("onClose", async () => {
  attachmentStorage.close();
  await close();
});

await app.listen({
  host: "0.0.0.0",
  port: Number(process.env.PORT ?? 3000)
});
