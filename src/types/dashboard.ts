export interface DashboardInsight {
  summary: string;
  highlights: string[];
  risks: string[];
  opportunities: string[];
  generatedBy: "ai" | "rule_based";
}

export interface DashboardDailyPoint {
  date: string;
  transactionCount: number;
  creditAmount: number;
  debitAmount: number;
  netFlow: number;
}

export interface DashboardMerchantPoint {
  merchant: string;
  transactionCount: number;
  totalAmount: number;
}

export interface DashboardLargestTransaction {
  id: string;
  transaction_type: string;
  merchant_or_sender: string;
  amount: number;
  currency: string | null;
  date: string;
  connectedAccount: {
    id: string;
    email_address: string;
  };
}

export interface DashboardAccountBreakdown {
  connectedAccountId: string;
  email_address: string;
  status: string;
  transactionCount: number;
  creditAmount: number;
  debitAmount: number;
  netFlow: number;
  lastSyncAt: string | null;
  lastSyncError: string | null;
}

export interface DashboardResponse {
  period: {
    days: number;
    startDate: string;
    endDate: string;
  };
  summary: {
    transactionCount: number;
    creditCount: number;
    debitCount: number;
    totalCreditAmount: number;
    totalDebitAmount: number;
    netFlow: number;
    averageCreditAmount: number;
    averageDebitAmount: number;
    activeDays: number;
    latestBalance: number | null;
    latestBalanceDate: string | null;
  };
  dailySeries: DashboardDailyPoint[];
  topSpendingMerchants: DashboardMerchantPoint[];
  topIncomeSources: DashboardMerchantPoint[];
  largestTransactions: DashboardLargestTransaction[];
  accountBreakdown: DashboardAccountBreakdown[];
  insights: DashboardInsight;
}
