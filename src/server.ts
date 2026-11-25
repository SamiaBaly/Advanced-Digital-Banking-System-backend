
import "dotenv/config";
import app from "./app";
import connectDB from "./config/db";

const PORT = Number(process.env.PORT) || 5000;

const startServer = async (): Promise<void> => {
  try {
    // Connect MongoDB first
    await connectDB();

    // Start Express server after database connection
    const server = app.listen(PORT, () => {
      console.log(`Digital Banking API running on port ${PORT}`);
    });

    // Handle unexpected promise errors
    process.on("unhandledRejection", (error) => {
      console.error("Unhandled Rejection:", error);

      server.close(() => {
        process.exit(1);
      });
    });
  } catch (error) {
    console.error("Server startup failed:", error);
    process.exit(1);
  }
};

void startServer();
