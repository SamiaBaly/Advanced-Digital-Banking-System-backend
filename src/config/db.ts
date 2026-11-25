
import mongoose from "mongoose";

const connectDB = async (): Promise<void> => {
  try {
    const mongoURI = process.env.MONGODB_URI;

    if (!mongoURI) {
      throw new Error("MONGODB_URI is missing in .env file");
    }

    await mongoose.connect(mongoURI, {
      dbName: "Advanced-Digital-Banking-System",
    });

    console.log("MongoDB Connected Successfully!");
    console.log(`Database Host: ${mongoose.connection.host}`);
    console.log(`Database Name: ${mongoose.connection.name}`);
  } catch (error) {
    console.error("MongoDB Connection Failed:", error);
    process.exit(1);
  }
};

export default connectDB;
