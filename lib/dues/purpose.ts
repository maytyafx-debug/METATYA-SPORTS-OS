export const invoicePurposeLabel = {
  dues: "شهریه",
  membership_registration: "پرداخت عضویت (ثبت‌نام)",
  membership_renewal: "پرداخت تمدید عضویت",
  competition_fee: "هزینهٔ شرکت در مسابقه",
} as const;

export type InvoicePurpose = keyof typeof invoicePurposeLabel;

export function purposeLabel(purpose: string | null | undefined): string {
  return purpose && purpose in invoicePurposeLabel
    ? invoicePurposeLabel[purpose as InvoicePurpose]
    : invoicePurposeLabel.dues;
}
