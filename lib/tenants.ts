export type TenantRecord = {
  id: string;
  name: string;
  transferTo: string;
  ivrDigit: string;
  inboundNumbers?: string[];
};

const fallbackTenants: TenantRecord[] = [
  {
    id: "tenant_main",
    name: "tellmo 本店",
    transferTo: process.env.TELLMO_DEFAULT_TRANSFER_TO ?? "+819000000000",
    ivrDigit: "1",
  },
];

function normalizeDigits(value: string): string {
  return value.replace(/\D/g, "");
}

function loadTenantsFromEnv(): TenantRecord[] | null {
  const raw = process.env.TELLMO_TENANTS_JSON;
  if (!raw) {
    return null;
  }

  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return null;
    }

    const tenants = parsed
      .filter((item) => item && typeof item === "object")
      .map((item) => ({
        id: String(item.id ?? ""),
        name: String(item.name ?? ""),
        transferTo: String(item.transferTo ?? item.transfer_to ?? ""),
        ivrDigit: String(item.ivrDigit ?? item.ivr_digit ?? ""),
        inboundNumbers: Array.isArray(item.inboundNumbers ?? item.inbound_numbers)
          ? (item.inboundNumbers ?? item.inbound_numbers)
              .filter((value: unknown) => typeof value === "string")
              .map((value: string) => value)
          : undefined,
      }))
      .filter((item) => item.id && item.name && item.transferTo && item.ivrDigit);

    return tenants.length > 0 ? tenants : null;
  } catch {
    return null;
  }
}

export function getTenants(): TenantRecord[] {
  return loadTenantsFromEnv() ?? fallbackTenants;
}

export function findTenantById(tenantId: string): TenantRecord | null {
  return getTenants().find((tenant) => tenant.id === tenantId) ?? null;
}

export function findTenantByInboundNumber(phone: string): TenantRecord | null {
  const digits = normalizeDigits(phone);
  if (!digits) {
    return null;
  }

  return (
    getTenants().find((tenant) =>
      (tenant.inboundNumbers ?? []).some((value) => {
        const inboundDigits = normalizeDigits(value);
        return inboundDigits === digits || inboundDigits.endsWith(digits) || digits.endsWith(inboundDigits);
      })
    ) ?? null
  );
}

export function findTenantByIvrDigit(digit: string): TenantRecord | null {
  return getTenants().find((tenant) => tenant.ivrDigit === digit.trim()) ?? null;
}

export function buildIvrPrompt(): string {
  return getTenants()
    .map((tenant) => `${tenant.name}は${tenant.ivrDigit}番`)
    .join("、");
}
