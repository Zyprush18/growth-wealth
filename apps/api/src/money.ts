/**
 * Deterministic income split (FR-02). Integer rupiah in, integer rupiah out.
 * Excess rounding goes to Uang Dingin so sum always equals gross.
 */
export function splitIncome(gross: number) {
  const g = Math.trunc(gross);
  const uang_pokok = Math.floor((g * 60) / 100);
  const dana_darurat = Math.floor((g * 20) / 100);
  const dana_keinginan = Math.floor((g * 10) / 100);
  const uang_dingin = g - uang_pokok - dana_darurat - dana_keinginan;
  return { uang_pokok, dana_darurat, dana_keinginan, uang_dingin };
}

export const FUND_SOURCES = ['pokok', 'darurat', 'keinginan', 'dingin'] as const;
export type FundSource = (typeof FUND_SOURCES)[number];

export type Balances = Record<FundSource, number>;

export interface PlanItemInput {
  name: string;
  amount: number;
  priority: number;
  fund_source: FundSource;
}

/** FR-04 impact: saldo pos − Σ item pos, status cukup/kurang. */
export function computeImpact(balances: Balances, items: PlanItemInput[], cashOnHand: number) {
  const impact = {} as Record<FundSource, { saldo: number; rencana: number; sisa: number; status: 'cukup' | 'kurang'; kurang: number }>;
  for (const pos of FUND_SOURCES) {
    const saldo = balances[pos];
    const rencana = items.filter((i) => i.fund_source === pos).reduce((s, i) => s + i.amount, 0);
    const sisa = saldo - rencana;
    impact[pos] = {
      saldo,
      rencana,
      sisa,
      status: sisa >= 0 ? 'cukup' : 'kurang',
      kurang: sisa < 0 ? -sisa : 0,
    };
  }
  const totalItems = items.reduce((s, i) => s + i.amount, 0);
  return {
    cash_on_hand: cashOnHand,
    cash_on_hand_after: cashOnHand - totalItems,
    impact,
  };
}

export function allocateBalances(inc: { uang_pokok: unknown; dana_darurat: unknown; dana_keinginan: unknown; uang_dingin: unknown }) {
  return {
    pokok: Number(inc.uang_pokok),
    darurat: Number(inc.dana_darurat),
    keinginan: Number(inc.dana_keinginan),
    dingin: Number(inc.uang_dingin),
  };
}

export function formatRupiah(n: number): string {
  const sign = n < 0 ? '-' : '';
  return `${sign}Rp ${Math.abs(Math.trunc(n)).toLocaleString('id-ID')}`;
}
