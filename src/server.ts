import { createApp } from "./app.js";
import { type Config, loadConfig } from "./config.js";
import { openDatabase } from "./db/database.js";

function start({ port, databasePath, cookieSecure }: Config): void {
  const { db, close } = openDatabase(databasePath);

  const server = createApp(db, { cookieSecure }).listen(port, (error) => {
    if (error) {
      console.error("Failed to start:", error.message);
      close();
      process.exitCode = 1;
      return;
    }
    console.log(`Listening on http://localhost:${port}`);
  });

  const shutdown = () => {
    server.close(() => close());
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

try {
  start(loadConfig(process.env));
} catch (error) {
  console.error(
    "Failed to start:",
    error instanceof Error ? error.message : error,
  );
  // Drizzle puts the SQLite reason for a failed migration in `cause`.
  if (error instanceof Error && error.cause) {
    console.error("Cause:", error.cause);
  }
  process.exitCode = 1;
}
