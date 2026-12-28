import { MongoClient } from "mongodb";

// The BetterAuth MongoDB adapter needs a Db handle at module evaluation time.
// The client connects lazily in connectDatabase(); dev.js sets MONGODB_URI before importing the app.
const uri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27099/bechedaw";

export const mongoClient = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
export const mongoDb = mongoClient.db();
