/** Ein Beleg im gespielten Lexware, so weit die Tests ihn brauchen. */
export interface PlayedVoucher {
  id: string; type: string; voucherStatus: string; voucherNumber?: string | undefined; voucherDate: string; contactName: string; totalGrossAmount: number; taxType: string; version?: number; remark?: string;
  files: string[]; voucherItems: { categoryId: string; amount?: number; taxAmount?: number; taxRatePercent?: number }[];
}
