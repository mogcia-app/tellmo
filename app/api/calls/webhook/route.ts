import { createAlertRecord, saveCallRecord, upsertCustomerRecord } from "@/lib/call-store";
import { findCustomerByPhoneAndTenant, resolveTenantIdByCustomerPhone } from "@/lib/customers";
import { buildIvrPrompt, findTenantById, findTenantByInboundNumber, findTenantByIvrDigit } from "@/lib/tenants";
import { NextResponse } from "next/server";
import { randomUUID } from "crypto";

export const runtime = "nodejs";

type VoiceWebhookPayload = {
  callId: string;
  from: string;
  to: string;
  status?: string;
  digits?: string;
  eventType?: string;
};

function toOptionalString(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function firstString(values: Array<unknown>): string | undefined {
  for (const value of values) {
    const parsed = toOptionalString(value);
    if (parsed) {
      return parsed;
    }
  }

  return undefined;
}

function parseFormPayload(params: URLSearchParams): VoiceWebhookPayload {
  return {
    callId:
      firstString([
        params.get("callId"),
        params.get("call_id"),
        params.get("callLegId"),
        params.get("call_leg_id"),
        params.get("CallSid"),
        params.get("id"),
      ]) ?? "",
    from:
      firstString([
        params.get("from"),
        params.get("fromNumber"),
        params.get("from_number"),
        params.get("caller"),
        params.get("From"),
      ]) ?? "",
    to:
      firstString([
        params.get("to"),
        params.get("toNumber"),
        params.get("to_number"),
        params.get("called"),
        params.get("To"),
      ]) ?? "",
    status:
      firstString([
        params.get("status"),
        params.get("callStatus"),
        params.get("call_status"),
        params.get("CallStatus"),
      ]) ?? undefined,
    digits:
      firstString([
        params.get("digits"),
        params.get("dtmf"),
        params.get("dtmfDigits"),
        params.get("dtmf_digits"),
        params.get("Digits"),
      ]) ?? undefined,
    eventType:
      firstString([
        params.get("eventType"),
        params.get("event_type"),
        params.get("event"),
      ]) ?? undefined,
  };
}

function parseJsonPayload(body: unknown): VoiceWebhookPayload {
  const source = body && typeof body === "object" ? (body as Record<string, unknown>) : {};

  return {
    callId:
      firstString([
        source.callId,
        source.call_id,
        source.callLegId,
        source.call_leg_id,
        source.id,
      ]) ?? "",
    from:
      firstString([
        source.from,
        source.fromNumber,
        source.from_number,
        source.caller,
      ]) ?? "",
    to:
      firstString([
        source.to,
        source.toNumber,
        source.to_number,
        source.called,
      ]) ?? "",
    status:
      firstString([
        source.status,
        source.callStatus,
        source.call_status,
      ]) ?? undefined,
    digits:
      firstString([
        source.digits,
        source.dtmf,
        source.dtmfDigits,
        source.dtmf_digits,
      ]) ?? undefined,
    eventType:
      firstString([
        source.eventType,
        source.event_type,
        source.event,
      ]) ?? undefined,
  };
}

async function parseWebhookRequest(request: Request): Promise<VoiceWebhookPayload | null> {
  const contentType = request.headers.get("content-type") ?? "";

  if (contentType.includes("application/x-www-form-urlencoded")) {
    const rawBody = await request.text();
    return parseFormPayload(new URLSearchParams(rawBody));
  }

  if (contentType.includes("application/json")) {
    return parseJsonPayload(await request.json());
  }

  return null;
}

function resolveTenant(payload: VoiceWebhookPayload): { tenantId: string | null; source: string } {
  if (payload.digits) {
    const selectedTenant = findTenantByIvrDigit(payload.digits);
    return {
      tenantId: selectedTenant?.id ?? null,
      source: "ivr",
    };
  }

  const inboundTenant = findTenantByInboundNumber(payload.to);
  if (inboundTenant) {
    return {
      tenantId: inboundTenant.id,
      source: "inbound_number",
    };
  }

  const customerTenantId = resolveTenantIdByCustomerPhone(payload.from);
  if (customerTenantId) {
    return {
      tenantId: customerTenantId,
      source: "known_customer",
    };
  }

  return {
    tenantId: null,
    source: "unresolved",
  };
}

export async function POST(request: Request) {
  const payload = await parseWebhookRequest(request);

  if (!payload) {
    return NextResponse.json(
      {
        ok: false,
        error: "Unsupported content-type. Expected application/json or application/x-www-form-urlencoded.",
      },
      { status: 415 }
    );
  }

  if (!payload.from || !payload.to) {
    return NextResponse.json(
      {
        ok: false,
        error: "Missing required fields: from, to.",
        received: payload,
      },
      { status: 400 }
    );
  }

  const callId = payload.callId || randomUUID();
  const normalizedPayload = {
    ...payload,
    callId,
  };

  const tenantResolution = resolveTenant(normalizedPayload);
  if (!tenantResolution.tenantId) {
    await saveCallRecord({
      callId,
      from: normalizedPayload.from,
      to: normalizedPayload.to,
      status: normalizedPayload.status,
      tenantId: null,
      tenantResolutionSource: tenantResolution.source,
    });

    await createAlertRecord({
      callId,
      tenantId: null,
      type: normalizedPayload.digits ? "ivr_invalid_selection" : "tenant_unresolved",
      message: normalizedPayload.digits
        ? `IVR selection "${normalizedPayload.digits}" did not match any tenant.`
        : "Tenant could not be resolved from inbound number or caller history.",
    });

    return NextResponse.json({
      action: "ivr",
      ivrPrompt: buildIvrPrompt(),
    });
  }

  const tenant = findTenantById(tenantResolution.tenantId);
  if (!tenant) {
    await saveCallRecord({
      callId,
      from: normalizedPayload.from,
      to: normalizedPayload.to,
      status: normalizedPayload.status,
      tenantId: tenantResolution.tenantId,
      tenantResolutionSource: tenantResolution.source,
    });

    await createAlertRecord({
      callId,
      tenantId: tenantResolution.tenantId,
      type: "tenant_missing",
      message: `Tenant "${tenantResolution.tenantId}" was resolved but no transfer settings were found.`,
    });

    return NextResponse.json({ action: "hangup" });
  }

  const customer = findCustomerByPhoneAndTenant(normalizedPayload.from, tenant.id);
  const customerId = await upsertCustomerRecord({
    customerId: customer?.id,
    tenantId: tenant.id,
    phone: normalizedPayload.from,
    name: customer?.name,
    source: customer ? "known_customer" : "caller",
  });

  await saveCallRecord({
    callId,
    from: normalizedPayload.from,
    to: normalizedPayload.to,
    status: normalizedPayload.status,
    tenantId: tenant.id,
    tenantResolutionSource: tenantResolution.source,
    customerId,
  });

  return NextResponse.json({
    action: "transfer",
    transferTo: tenant.transferTo,
  });
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    route: "/api/calls/webhook",
    usage: "POST NTT CPaaS voice event payload and receive routing instructions",
    requiredFields: ["from", "to"],
    optionalFields: ["status", "digits", "eventType"],
    generatedFields: ["callId"],
    acceptedAliases: {
      callId: ["callId", "call_id", "callLegId", "call_leg_id", "id"],
      from: ["from", "fromNumber", "from_number", "caller"],
      to: ["to", "toNumber", "to_number", "called"],
      status: ["status", "callStatus", "call_status"],
      digits: ["digits", "dtmf", "dtmfDigits", "dtmf_digits"],
      eventType: ["eventType", "event_type", "event"],
    },
    env: ["TELLMO_TENANTS_JSON", "TELLMO_CUSTOMERS_JSON", "TELLMO_DEFAULT_TRANSFER_TO"],
  });
}
