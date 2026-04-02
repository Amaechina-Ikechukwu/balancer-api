export interface SupportedBank {
  key: string;
  name: string;
  aliases: string[];
  senderAddresses: string[];
}

export const supportedBanks: SupportedBank[] = [
  {
    key: "gtbank",
    name: "GTBank",
    aliases: ["gtbank", "guaranty trust bank", "guaranty trust", "gtb"],
    senderAddresses: ["gtbank.com", "ealerts.gtbank.com", "transaction.alerts@gtbank.com"]
  },
  {
    key: "access-bank",
    name: "Access Bank",
    aliases: ["access bank", "accessbank", "access"],
    senderAddresses: ["accessbankplc.com", "transactionalert.accessbankplc.com"]
  },
  {
    key: "first-bank",
    name: "First Bank",
    aliases: ["first bank", "firstbank", "first bank of nigeria", "fbn"],
    senderAddresses: ["firstbanknigeria.com", "transactionalerts.firstbanknigeria.com"]
  },
  {
    key: "uba",
    name: "UBA",
    aliases: ["uba", "united bank for africa"],
    senderAddresses: ["ubagroup.com", "notify.ubagroup.com"]
  },
  {
    key: "zenith-bank",
    name: "Zenith Bank",
    aliases: ["zenith", "zenith bank"],
    senderAddresses: ["zenithbank.com", "alerts.zenithbank.com"]
  },
  {
    key: "opay",
    name: "OPay",
    aliases: ["opay", "o pay"],
    senderAddresses: ["opay-inc.com", "alerts.opay-inc.com"]
  }
];

export function normalizeBankValue(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function deriveBankKey(value: string): string {
  return normalizeBankValue(value).replace(/\s+/g, "-");
}

export function searchSupportedBanks(query: string): SupportedBank[] {
  const normalizedQuery = normalizeBankValue(query);
  if (!normalizedQuery) {
    return [];
  }

  return supportedBanks.filter((bank) => {
    if (normalizeBankValue(bank.name).includes(normalizedQuery)) {
      return true;
    }

    return bank.aliases.some((alias) => normalizeBankValue(alias).includes(normalizedQuery));
  });
}

export function resolveBankByInput(input: string): SupportedBank | null {
  const normalizedInput = normalizeBankValue(input);
  if (!normalizedInput) {
    return null;
  }

  return (
    supportedBanks.find((bank) => normalizeBankValue(bank.key) === normalizedInput) ??
    supportedBanks.find((bank) => normalizeBankValue(bank.name) === normalizedInput) ??
    supportedBanks.find(
      (bank) => bank.aliases.some((alias) => normalizeBankValue(alias) === normalizedInput)
    ) ??
    null
  );
}
