import { Router } from "express";

import { requireAuth } from "../middleware/auth";
import { syncUserEmails } from "../services/sync";

const router = Router();

router.post("/me", requireAuth, async (req, res, next) => {
  try {
    const month = req.body.month ? Number(req.body.month) : undefined;
    const year = req.body.year ? Number(req.body.year) : undefined;

    const result = await syncUserEmails(req.authUser!.id, {
      month,
      year
    });
    return res.status(200).json(result);
  } catch (error) {
    return next(error);
  }
});

export default router;
