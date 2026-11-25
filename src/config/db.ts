
import mongoose from "mongoose";

let connectionPromise: Promise<typeof mongoose> | null = null;

const connectDB = async (): Promise<void> => {
  const mongoURI = process.env.MONGODB_URI;

  if (!mongoURI) {
    throw new Error("MONGODB_URI is missing");
  }

  if (mongoose.connection.readyState === 1) {
    return;
  }

  if (!connectionPromise) {
    connectionPromise = mongoose.connect(mongoURI, {
      dbName: "Advanced-Digital-Banking-System",
      serverSelectionTimeoutMS: 10000,
    }).catch((error) => {
      connectionPromise = null;
      throw error;
    });
  }

  await connectionPromise;

  console.log("MongoDB Connected Successfully!");
  console.log(`Database Host: ${mongoose.connection.host}`);
  console.log(`Database Name: ${mongoose.connection.name}`);
};

export default connectDB;
