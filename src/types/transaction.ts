export interface ParsedTransaction {
  transaction_type: string;
  amount: string | null;
  currency: string | null;
  date: string;
  merchant_or_sender: string | null;
  account_number_masked: string | null;
  balance: string | null;
}

export interface SyncResult {
  connectedAccountsScanned: number;
  candidateMessagesFound: number;
  messagesExamined: number;
  messagesFilteredOut: number;
  transactionsStored: number;
}
