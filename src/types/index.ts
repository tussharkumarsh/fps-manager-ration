export interface FamilyMember {
  msNo: number;
  nameEng: string;
  nameLL?: string;
  hofn?: string;
  memberId?: string;
  age?: string;
  uid?: string;
  mobile?: string;
  relation?: string;
  motherName?: string;
  fatherName?: string;
  gender?: string;
}

export interface Customer {
  srcNo: string;
  name: string;
  lastDispatched?: string;
  scheme?: "PHH" | "AAY";
  /** Scheme exactly as in the beneficiary file (AAY, PHH, NPH, ANNAPURNA, …). */
  schemeName?: string;
  // Enrichment fields from the government "FPS Beneficiary Detail" export
  // (Ration Card No. in that file === srcNo here).
  sNo?: number;
  areaType?: string;
  status?: string;
  memberCount?: number;
  mobile?: string;
  familyHead?: string;
  members?: FamilyMember[];
  // Manually disabled (moved to another shop, deceased, stopped collecting, etc.)
  // — hidden everywhere by default; only Customer Master can opt to show them.
  disabled?: boolean;
  disabledReason?: string;
  disabledAt?: string;
  // From the government beneficiary file ("FPS-wise RC & Member Details").
  /** FPS whose file this card last came from (empty = own, imported before this existed). */
  sourceFpsId?: string;
  sourceFpsName?: string;
  /** When this card was last present in an uploaded file (ISO). */
  portalSyncedAt?: string;
  approvalDate?: string;
  approvedBy?: string;
  /** "A" (Verified and Approved) / "U" (Yet to be Scanned). */
  statusCode?: string;
  /** The head's mobile exactly as in the file, usually masked. */
  portalMobile?: string;
}

export interface SchemeCounts {
  rcs: number;
  m1anarc: number;
  units: number;
  anam: number;
}

/**
 * One shop's row from the government "FPS Wise Scheme Wise UID Count"
 * report, as of the report's "Updated On" time.
 */
export interface ShopProfile {
  shopFpsId: string;
  officeCode: string;
  dealerName: string;
  mobile: string;
  shopNo: string;
  village: string;
  tehsil: string;
  licenseNo: string;
  shopType: string;
  district: string;
  dfso: string;
  tfso: string;
  reportUpdatedOn: string;
  reportUpdatedAt: string;
  counts: Record<"na" | "aay" | "phh" | "total", SchemeCounts>;
  uploadedAt: string;
}

/** The FPS and offices a beneficiary file belongs to (its header lines). */
export interface BeneficiaryMeta {
  sourceFpsId: string;
  sourceFpsName: string;
  district: string;
  dfso: string;
  tfso: string;
  officeCode: string;
}

/** The footer summary printed at the bottom of a beneficiary file; null = not in the file. */
export type BeneficiaryFooter = Record<
  | "totalCards" | "femaleHof" | "maleHof" | "totalMembers"
  | "age0to5" | "age5to12" | "age12to60" | "age60plus"
  | "validUid" | "invalidUid" | "validMobile" | "invalidMobile"
  | "female" | "male",
  number | null
> & { maleHofn: string | null; femaleHofn: string | null };

/** One beneficiary-file upload: the file's header and footer, and what the merge did. */
export interface BeneficiaryImport extends BeneficiaryMeta {
  id: string;
  fpsId: string;
  fileName: string;
  importedAt: string;
  cards: number;
  members: number;
  aayCards: number;
  phhCards: number;
  footer: BeneficiaryFooter;
  newCards: number;
  updatedCards: number;
  missingCards: number;
}

export interface Transaction {
  /** The shop it was recorded at. */
  fpsId?: string;
  id: string;
  slNo: number;
  srcNo: string;
  scheme: "PHH" | "AAY";
  availType: "Authenticated" | "OTP" | "IRIS";
  receiptNo: string;
  date: string;
  wheat: number;
  rice: number;
  sugar: number;
  saree: number;
  jowar: number;
  amount: number;
  portability: string;
  authTransTime?: string;
  /**
   * Quantities of commodities the portal sent that have no column above
   * (e.g. a new scheme item), keyed by the portal's name. Read items through
   * lib/commodities (txItems), never by listing fields by hand.
   */
  extraItems?: Record<string, number>;
  customerName?: string;
  monthDate?: string;
  /**
   * Allocation (ration) month the record belongs to on the portal, as
   * synced. Not always the calendar month of `date`: one allocation can be
   * distributed over several months (e.g. April 2026's covered April–June).
   */
  year?: string;
  month?: string;
}

export interface FPSSettings {
  distCode: string;
  fpsId: string;
  month: string;
  year: string;
  fpsName?: string;
  /** The calendar month (IST, "2026-12") in which month/year were chosen; see rollSettingsMonth. */
  chosenIn?: string;
}

export interface SyncLog {
  id: string;
  timestamp: string;
  month: string;
  year: string;
  transactionCount: number;
  status: "success" | "error";
  message?: string;
}

export interface ScmSyncLog {
  id: string;
  timestamp: string;
  month: string;
  year: string;
  /** Allotment rows saved as received stock. */
  allotmentRows: number;
  status: "success" | "error";
  message?: string;
}

export interface DailySummary {
  date: string;
  /** Distinct PHH ration cards served, whatever they took. */
  phhFamilies: number;
  /** Distinct AAY ration cards served, whatever they took. */
  aayFamilies: number;
  /** Quantity per item key (see lib/commodities) given to PHH, AAY, and in all. Items with nothing are absent. */
  phh: Record<string, number>;
  aay: Record<string, number>;
  total: Record<string, number>;
  totalAmount: number;
  totalTransactions: number;
  /** Distinct ration cards (families) served — a family with two visits counts once. */
  totalFamilies: number;
}

export interface MonthlyStats {
  authCount: number;
  otpCount: number;
  irisCount: number;
}

export interface ChartDataPoint {
  date: string;
  /** Quantity per item key handed out that day. */
  items: Record<string, number>;
  phh: number;
  aay: number;
}

/** A commodity's stock for a ration month (or all months), from the backend's saved data. */
export interface StockFigure {
  /** Item key (see lib/commodities): "wheat", "rice", … or e.g. "wheat-pmgkay". */
  key: string;
  /** The commodity's name as the portal gives it. */
  name?: string;
  /** Unit as the register gives it ("" when unknown). */
  unit?: string;
  /** "register": the government's stock register; "allotment": only the SCM allotment is known; "mixed": dealers differ. */
  source: "register" | "allotment" | "mixed";
  allotted: number;
  opening: number;
  /** What came in; with source "allotment", the allotted quantity. */
  received: number;
  distributed: number;
  closing: number;
}

export interface InventoryItem {
  id: string;
  name: string;
  unit: string;
  txField: "wheat" | "rice" | "sugar" | "jowar" | "";
  active: boolean;
}

export interface InventoryLedgerEntry {
  fpsId: string;
  year: string;
  month: string;
  itemId: string;
  received: number;
  distributed: number;
  closing: number;
}

export interface GovStockRegisterEntry {
  fpsId: string;
  year: string;
  month: string;
  commodity: string;
  unit: string;
  alloted: number;
  /** Allotment per scheme (PHH, AAY, …), from the Detailed Allotment report. */
  allotedByScheme?: Record<string, number>;
  opening: number;
  receivedRegular: number;
  receivedExtra: number;
  receivedMoved: number;
  issued: number;
  closing: number;
  fetchedAt: string;
}

/**
 * Hand-entered machine distribution for one item in one month. `opening` is
 * only used for an item's first recorded month; after that it is the
 * previous month's closing.
 */
export interface MachineDistributionItem {
  opening: number | null;
  allotted: number;
  /** Permit issued with the allotment; "" (or absent, on months saved before it existed) when not entered. */
  permitNo?: string;
  /** Permit issue date, "YYYY-MM-DD"; "" or absent when not entered. */
  permitDate?: string;
  distributed: number;
}

/** Item key (e.g. "wheat") -> that month's figures. */
export type MachineDistributionEntries = Record<string, MachineDistributionItem>;

export interface MachineDistribution {
  fpsId: string;
  year: string;
  month: string;
  entries: MachineDistributionEntries;
  updatedAt: string;
}

/** Daily goshwara: the month's start stock per item key, as the dealer corrected and saved it. */
export type GoshwaraStartEntries = Record<string, { opening: number; received: number }>;

export interface GoshwaraStartStock {
  fpsId: string;
  year: string;
  month: string;
  entries: GoshwaraStartEntries;
  updatedAt: string;
}

/** Particular key (e.g. "wheat") -> hand-entered PHH/AAY figures. */
export type ManualGoshwaraEntries = Record<string, { phh: number; aay: number }>;

export interface ManualGoshwara {
  fpsId: string;
  year: string;
  month: string;
  entries: ManualGoshwaraEntries;
  updatedAt: string;
}

/** A dealer's saved contact details for another shop (FPS) whose ration cards collect at theirs. */
export interface OtherShop {
  /** The dealer who saved it. */
  fpsId?: string;
  /** The other shop's FPS number, as the ePOS portability column shows it. */
  shopFpsId: string;
  shopName: string;
  dealerName: string;
  mobile: string;
  altMobile: string;
  address: string;
  notes: string;
  updatedAt: string;
}

/** A shop from the portal's public FPS directory ("FPS Details" per AFSO office). */
export interface FpsDirectoryEntry {
  shopFpsId: string;
  /** AFSO office code — the first 7 digits of the FPS number. */
  officeCode: string;
  ownerName: string;
  terminalId: string;
  /** The portal only ever shows it masked, e.g. "XXXXX-X9211". */
  mobileMasked: string;
  distName: string;
  afsoName: string;
  totalCards: number;
  longitude: number | null;
  latitude: number | null;
  fetchedAt: string;
}

/** One nightly auto-sync job and how it ended (ok null = ran out of time). */
export interface SyncRun {
  id: string;
  fpsId: string;
  job: "transactions" | "scm" | string;
  year: string;
  month: string;
  startedAt: string;
  finishedAt: string | null;
  ok: boolean | null;
  detail: string;
}

/** One day of a shop's distribution, from the portal's public day-wise report. */
export interface ShopActivityDay {
  /** YYYY-MM-DD */
  date: string;
  /** "HH:mm:ss" of the day's last transaction ("" when unknown). */
  lastTime: string;
  /** Distinct ration cards served that day. */
  cards: number;
}

/** A shop's distribution days for one allocation month, as stored. */
export interface ShopMonthActivity {
  shopFpsId: string;
  year: string;
  /** "1".."12" */
  month: string;
  days: ShopActivityDay[];
  fetchedAt: string;
}
