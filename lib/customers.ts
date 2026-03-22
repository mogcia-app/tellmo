export type CustomerRecord = {
  id: string;
  tenantId: string;
  name: string;
  phone: string;
};

const fallbackCustomers: CustomerRecord[] = [
  {
    id: "cust_001",
    tenantId: "tenant_main",
    name: "株式会社オオハシ物流",
    phone: "+819012345678",
  },
];

function normalizeDigits(value: string): string {
  return value.replace(/\D/g, "");
}

function loadCustomersFromEnv(): CustomerRecord[] | null {
  const raw = process.env.TELLMO_CUSTOMERS_JSON ?? process.env.TELMO_CUSTOMERS_JSON;
  if (!raw) {
    return null;
  }

  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return null;
    }

    const customers = parsed
      .filter((item) => item && typeof item === "object")
      .map((item) => ({
        id: String(item.id ?? ""),
        tenantId: String(item.tenantId ?? item.tenant_id ?? ""),
        name: String(item.name ?? ""),
        phone: String(item.phone ?? ""),
      }))
      .filter((item) => item.id && item.tenantId && item.name && item.phone);

    return customers.length > 0 ? customers : null;
  } catch {
    return null;
  }
}

function getCustomers(): CustomerRecord[] {
  return loadCustomersFromEnv() ?? fallbackCustomers;
}

function findMatchingCustomers(phone: string): CustomerRecord[] {
  const incomingDigits = normalizeDigits(phone);
  if (!incomingDigits) {
    return [];
  }

  return getCustomers().filter((customer) => {
    const customerDigits = normalizeDigits(customer.phone);
    return (
      customerDigits === incomingDigits ||
      customerDigits.endsWith(incomingDigits) ||
      incomingDigits.endsWith(customerDigits)
    );
  });
}

export function findCustomerByPhoneAndTenant(phone: string, tenantId: string): CustomerRecord | null {
  return findMatchingCustomers(phone).find((customer) => customer.tenantId === tenantId) ?? null;
}

export function resolveTenantIdByCustomerPhone(phone: string): string | null {
  const tenantIds = [...new Set(findMatchingCustomers(phone).map((customer) => customer.tenantId))];
  return tenantIds.length === 1 ? tenantIds[0] : null;
}
