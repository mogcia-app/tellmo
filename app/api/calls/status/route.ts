import { createComplianceAlertRecord, updateCallStatus } from "@/lib/call-store";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

type StatusPayload = {
  callId: string;
  status: string;
  tenantId?: string;
  customerId?: string;
  durationSeconds?: number;
  direction?: string;
  answeredBy?: string;
};

type CompliancePayload = {
  callId: string;
  tenantId: string;
  score: number;
  category: string;
  summary: string;
  transcriptExcerpt?: string;
  aiProvider?: string;
};

function toOptionalString(value: string | null): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function toOptionalNumber(value: string | null): number | undefined {
  if (!value) {
    return undefined;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function parseFormPayload(params: URLSearchParams): StatusPayload {
  return {
    callId:
      toOptionalString(
        params.get("callId") ??
          params.get("call_id") ??
          params.get("callLegId") ??
          params.get("call_leg_id") ??
          params.get("CallSid")
      ) ?? "",
    status:
      toOptionalString(
        params.get("status") ??
          params.get("callStatus") ??
          params.get("call_status") ??
          params.get("CallStatus")
      ) ?? "",
    tenantId: toOptionalString(params.get("tenantId")),
    customerId: toOptionalString(params.get("customerId")),
    durationSeconds:
      toOptionalNumber(
        params.get("durationSeconds") ??
          params.get("duration_seconds") ??
          params.get("callDuration") ??
          params.get("CallDuration")
      ),
    direction:
      toOptionalString(params.get("direction") ?? params.get("callDirection") ?? params.get("Direction")),
    answeredBy:
      toOptionalString(params.get("answeredBy") ?? params.get("answered_by") ?? params.get("AnsweredBy")),
  };
}

async function parseStatusRequest(request: Request): Promise<StatusPayload | null> {
  const contentType = request.headers.get("content-type") ?? "";

  if (contentType.includes("application/x-www-form-urlencoded")) {
    const rawBody = await request.text();
    return parseFormPayload(new URLSearchParams(rawBody));
  }

  if (contentType.includes("application/json")) {
    const payload = (await request.json()) as Partial<StatusPayload>;
    return {
      callId: String(payload.callId ?? ""),
      status: String(payload.status ?? ""),
      tenantId: payload.tenantId ? String(payload.tenantId) : undefined,
      customerId: payload.customerId ? String(payload.customerId) : undefined,
      durationSeconds:
        typeof payload.durationSeconds === "number" ? payload.durationSeconds : undefined,
      direction: payload.direction ? String(payload.direction) : undefined,
      answeredBy: payload.answeredBy ? String(payload.answeredBy) : undefined,
    };
  }

  return null;
}

export async function POST(request: Request) {
  const payload = await parseStatusRequest(request);

  if (!payload) {
    return NextResponse.json(
      {
        ok: false,
        error: "Unsupported content-type. Expected application/json or application/x-www-form-urlencoded.",
      },
      { status: 415 }
    );
  }

  if (!payload.callId || !payload.status) {
    return NextResponse.json(
      {
        ok: false,
        error: "Missing required fields: callId and status.",
      },
      { status: 400 }
    );
  }

  await updateCallStatus(payload);

  return NextResponse.json({
    ok: true,
    callId: payload.callId,
    status: payload.status,
  });
}

export async function PUT(request: Request) {
  const payload = (await request.json()) as Partial<CompliancePayload>;

  if (
    !payload.callId ||
    !payload.tenantId ||
    typeof payload.score !== "number" ||
    !payload.category ||
    !payload.summary
  ) {
    return NextResponse.json(
      {
        ok: false,
        error: "Missing required fields: callId, tenantId, score, category, summary.",
      },
      { status: 400 }
    );
  }

  await createComplianceAlertRecord({
    callId: String(payload.callId),
    tenantId: String(payload.tenantId),
    score: payload.score,
    category: String(payload.category),
    summary: String(payload.summary),
    transcriptExcerpt: payload.transcriptExcerpt ? String(payload.transcriptExcerpt) : undefined,
    aiProvider: payload.aiProvider ? String(payload.aiProvider) : undefined,
  });

  return NextResponse.json({
    ok: true,
    callId: payload.callId,
    type: "compliance",
  });
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    route: "/api/calls/status",
    usage: {
      post: "Update call status in Firestore",
      put: "Append compliance alert in Firestore",
    },
  });
}
