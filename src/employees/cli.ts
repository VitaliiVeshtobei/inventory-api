import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { loadConfig } from "../config.js";
import { openDatabase } from "../db/database.js";
import { manageEmployees } from "./manage-employees.js";

/** Asks for a password in the terminal without displaying what is typed. */
function askPassword(): Promise<string> {
  return new Promise((resolve, reject) => {
    // In terminal mode readline echoes the input itself, so discard its output.
    const output = new Writable({
      write: (_chunk, _encoding, done) => done(),
    });
    const readline = createInterface({
      input: process.stdin,
      output,
      terminal: true,
    });
    // Ctrl+C and Ctrl+D close the interface without an answer. After an answer
    // this has no effect, because the promise is already settled.
    readline.once("close", () => {
      process.stdout.write("\n");
      reject(new Error("Cancelled: no password was entered"));
    });
    process.stdout.write("Password: ");
    readline.question("", (password) => {
      resolve(password);
      readline.close();
    });
  });
}

try {
  const { databasePath } = loadConfig(process.env);
  const { db, close } = openDatabase(databasePath);
  try {
    console.log(await manageEmployees(db, process.argv.slice(2), askPassword));
  } finally {
    close();
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  // Drizzle puts the SQLite reason for a failed query in `cause`.
  if (error instanceof Error && error.cause) {
    console.error("Cause:", error.cause);
  }
  process.exitCode = 1;
}
