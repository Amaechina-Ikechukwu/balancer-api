import { Router } from "express";

import { searchSupportedBanks, supportedBanks } from "../config/banks";

const router = Router();

router.get("/", (_req, res) => {
  return res.status(200).json({
    banks: supportedBanks.map((bank) => ({
      key: bank.key,
      name: bank.name,
      aliases: bank.aliases
    }))
  });
});

router.get("/search", (req, res) => {
  const query = String(req.query.q ?? "").trim();
  if (!query) {
    return res.status(200).json({ banks: [] });
  }

  const matches = searchSupportedBanks(query).map((bank) => ({
    key: bank.key,
    name: bank.name,
    aliases: bank.aliases
  }));

  return res.status(200).json({ banks: matches });
});

export default router;
