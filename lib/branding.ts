import { prisma } from "@/lib/prisma";
import { readAttachmentObject } from "@/lib/storage";
import type { ReportCompany } from "@/lib/pdfReports";

/** Load company branding fields + optional logo bytes for PDF headers. */
export async function loadReportCompany(companyId: string): Promise<ReportCompany | null> {
  const company = await prisma.company.findFirst({
    where: { id: companyId },
    select: {
      name: true,
      logoUrl: true,
      logoStorageKey: true,
      brandPrimaryColor: true,
      subscriptionPlan: true,
    },
  });
  if (!company) return null;

  let logoBuffer: Buffer | null = null;
  if (company.logoStorageKey?.startsWith(`${companyId}/`)) {
    logoBuffer = await readAttachmentObject(company.logoStorageKey);
  }

  return {
    name: company.name,
    logoUrl: company.logoUrl,
    brandPrimaryColor: company.brandPrimaryColor,
    subscriptionPlan: company.subscriptionPlan,
    logoBuffer,
  };
}
