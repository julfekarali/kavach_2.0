import "dotenv/config";
import admin from "firebase-admin";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let database = null;
let firebaseError = null;

try {
  if (!admin.apps.length) {
    let credential;
    if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
      credential = admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON));
    } else {
      const configuredPath = process.env.GOOGLE_APPLICATION_CREDENTIALS || "./serviceAccountKey.json";
      const keyPath = path.isAbsolute(configuredPath) ? configuredPath : path.resolve(__dirname, "..", configuredPath);
      if (!fs.existsSync(keyPath)) {
        throw new Error(`Firebase service account not found at ${keyPath}. Add server/serviceAccountKey.json or set GOOGLE_APPLICATION_CREDENTIALS.`);
      }
      credential = admin.credential.cert(JSON.parse(fs.readFileSync(keyPath, "utf8")));
    }

    if (!process.env.FIREBASE_DATABASE_URL) {
      throw new Error("FIREBASE_DATABASE_URL is missing. Set it in server/.env to your Realtime Database URL.");
    }

    admin.initializeApp({
      credential,
      databaseURL: process.env.FIREBASE_DATABASE_URL,
    });
  }
  database = admin.database();
} catch (error) {
  firebaseError = error.message;
  console.warn("Firebase Realtime Database is not configured:", firebaseError);
}

export { database, firebaseError, admin };
