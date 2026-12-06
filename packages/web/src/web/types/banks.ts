/**
 * SRI LANKA BANK REGISTER
 * ---------------------------------------------------------------------------
 * Licensed Commercial Banks and Licensed Specialised Banks as published by the
 * Central Bank of Sri Lanka (list as at 31 May 2026), used by the Cheques
 * Registry (PDC) "Issuing Local Bank" picker.
 */

export type BankEntry = { name: string; short: string; category: "Commercial" | "Specialised" };

export const SRI_LANKA_BANKS: BankEntry[] = [
  // ── Licensed Commercial Banks ──
  { name: "Amana Bank PLC", short: "Amana", category: "Commercial" },
  { name: "Bank of Ceylon", short: "BOC", category: "Commercial" },
  { name: "Bank of China Limited", short: "Bank of China", category: "Commercial" },
  { name: "Cargills Bank PLC", short: "Cargills", category: "Commercial" },
  { name: "Citibank, N.A.", short: "Citibank", category: "Commercial" },
  { name: "Commercial Bank of Ceylon PLC", short: "ComBank", category: "Commercial" },
  { name: "Deutsche Bank AG, Colombo Branch", short: "Deutsche", category: "Commercial" },
  { name: "DFCC Bank PLC", short: "DFCC", category: "Commercial" },
  { name: "Habib Bank Ltd", short: "Habib", category: "Commercial" },
  { name: "Hatton National Bank PLC", short: "HNB", category: "Commercial" },
  { name: "Indian Bank", short: "Indian Bank", category: "Commercial" },
  { name: "Indian Overseas Bank", short: "IOB", category: "Commercial" },
  { name: "MCB Bank Ltd", short: "MCB", category: "Commercial" },
  { name: "National Development Bank PLC", short: "NDB", category: "Commercial" },
  { name: "Nations Trust Bank PLC", short: "NTB", category: "Commercial" },
  { name: "Pan Asia Banking Corporation PLC", short: "Pan Asia", category: "Commercial" },
  { name: "People's Bank", short: "People's Bank", category: "Commercial" },
  { name: "Public Bank Berhad", short: "Public Bank", category: "Commercial" },
  { name: "Sampath Bank PLC", short: "Sampath", category: "Commercial" },
  { name: "Seylan Bank PLC", short: "Seylan", category: "Commercial" },
  { name: "Standard Chartered Bank", short: "StanChart", category: "Commercial" },
  { name: "State Bank of India", short: "SBI", category: "Commercial" },
  { name: "The Hongkong & Shanghai Banking Corporation Ltd", short: "HSBC", category: "Commercial" },
  { name: "Union Bank of Colombo PLC", short: "Union Bank", category: "Commercial" },

  // ── Licensed Specialised Banks ──
  { name: "Housing Development Finance Corporation Bank of Sri Lanka", short: "HDFC", category: "Specialised" },
  { name: "National Savings Bank", short: "NSB", category: "Specialised" },
  { name: "Pradeshiya Sanwardhana Bank (Regional Development Bank)", short: "RDB", category: "Specialised" },
  { name: "Sanasa Development Bank PLC", short: "SDB", category: "Specialised" },
  { name: "Sri Lanka Savings Bank Ltd", short: "SLSB", category: "Specialised" },
  { name: "State Mortgage & Investment Bank", short: "SMIB", category: "Specialised" },
];

/** Options for the searchable Issuing Local Bank picker. */
export const BANK_OPTIONS = SRI_LANKA_BANKS.map((b) => ({
  value: b.name,
  label: b.name,
  hint: `${b.short} · Licensed ${b.category} Bank`,
  keywords: `${b.short} ${b.category} sri lanka bank`,
}));
