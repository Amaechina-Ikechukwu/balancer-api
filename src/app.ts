import express from "express";

import { env } from "./config/env";
import authRouter from "./routes/auth";
import banksRouter from "./routes/banks";
import syncRouter from "./routes/sync";
import usersRouter from "./routes/users";

export function createApp() {
  const app = express();

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && env.frontendOrigins.includes(origin)) {
      res.header("Access-Control-Allow-Origin", origin);
      res.header("Vary", "Origin");
    }

    res.header("Access-Control-Allow-Headers", "Content-Type, Authorization");
    res.header("Access-Control-Allow-Methods", "GET,POST,DELETE,OPTIONS");

    if (req.method === "OPTIONS") {
      return res.sendStatus(204);
    }

    return next();
  });

  app.use(express.json());

  app.get("/health", (_req, res) => {
    res.status(200).json({ status: "ok" });
  });

  app.use("/banks", banksRouter);
  app.use("/users", usersRouter);
  app.use("/auth", authRouter);
  app.use("/sync", syncRouter);

  app.use((error: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(500).json({
      error: error.message || "Internal server error."
    });
  });

  return app;
}
