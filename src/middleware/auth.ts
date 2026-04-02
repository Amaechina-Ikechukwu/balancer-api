import { NextFunction, Request, Response } from "express";

import { verifyAccessToken } from "../utils/token";

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const authorization = req.headers.authorization;
    if (!authorization?.startsWith("Bearer ")) {
      return res.status(401).json({ error: "Missing bearer token." });
    }

    const token = authorization.slice("Bearer ".length).trim();
    const payload = verifyAccessToken(token);

    req.authUser = {
      id: payload.sub,
      email: payload.email
    };

    return next();
  } catch (error) {
    return res.status(401).json({
      error: error instanceof Error ? error.message : "Invalid access token."
    });
  }
}
