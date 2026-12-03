import {
  InventoryReconciliation
} from "./modules/products/inventoryReconciliation.model.js";

import { OrderBlacklist } from "./modules/orders/order.blacklist.model.js";
import "dotenv/config";
import app from "./app.js";
import { connectDB } from "./config/database.js";



async function startServer() {
  try {
    const connected = await connectDB();

    if (!connected) {
      throw new Error("MongoDB connection failed");
    }

    // Initialize reconciliation storage before accepting requests.
    try {
      await InventoryReconciliation.createCollection();
    } catch (error) {
      if (error.code !== 48) throw error;
    }

    await InventoryReconciliation.createIndexes();

    console.log("Inventory reconciliation indexes ready");

    // Fraud protection storage must be ready
    // before accepting checkout requests.

    try {
      await OrderBlacklist.createCollection();
    } catch (error) {
      if (error.code !== 48) throw error;
    }

    await OrderBlacklist.createIndexes();

    console.log("Fraud blacklist indexes ready");

    const PORT = Number(process.env.PORT || 3000);

    const server = app.listen(PORT, "0.0.0.0", () => {
      console.log(`EverythingBD Backend running on port ${PORT}`);
      console.log("MongoDB: Connected");
    });

    server.on("error", (error) => {
      console.error("Server listen error:", error);
      process.exit(1);
    });

    process.on("SIGTERM", () => {
      server.close(() => process.exit(0));
    });
  } catch (error) {
    console.error("Backend startup failed:", error);
    process.exitCode = 1;
  }
}

startServer();
