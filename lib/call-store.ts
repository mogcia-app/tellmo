import { getServerFirestore } from "@/lib/firestore-server";
import { FieldValue } from "firebase-admin/firestore";

type CallRecordInput = {
  callId: string;
  from: string;
  to: string;
  status?: string;
  tenantId: string | null;
  tenantResolutionSource: string;
  customerId?: string;
};

type CustomerRecordInput = {
  customerId?: string;
  tenantId: string;
  phone: string;
  name?: string;
  source: "known_customer" | "caller";
};

type AlertRecordInput = {
  callId: string;
  tenantId: string | null;
  type: "tenant_unresolved" | "ivr_invalid_selection" | "tenant_missing";
  message: string;
};

type ComplianceAlertRecordInput = {
  callId: string;
  tenantId: string;
  score: number;
  category: string;
  summary: string;
  transcriptExcerpt?: string;
  aiProvider?: string;
};

type CallStatusUpdateInput = {
  callId: string;
  status: string;
  tenantId?: string | null;
  customerId?: string | null;
  durationSeconds?: number | null;
  direction?: string | null;
  answeredBy?: string | null;
};

const terminalStatuses = new Set([
  "completed",
  "canceled",
  "busy",
  "failed",
  "no-answer",
  "ended",
]);

function normalizeDigits(value: string): string {
  return value.replace(/\D/g, "");
}

function customerDocumentId(input: CustomerRecordInput): string {
  if (input.customerId) {
    return input.customerId;
  }

  return `${input.tenantId}_${normalizeDigits(input.phone)}`;
}

export async function saveCallRecord(input: CallRecordInput): Promise<void> {
  const db = getServerFirestore();
  if (!db) {
    return;
  }

  try {
    await db.collection("calls").doc(input.callId).set(
      {
        call_id: input.callId,
        from: input.from,
        to: input.to,
        status: input.status ?? "ringing",
        tenant_id: input.tenantId,
        tenant_resolution_source: input.tenantResolutionSource,
        customer_id: input.customerId ?? null,
        updated_at: FieldValue.serverTimestamp(),
        created_at: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    console.error("[call-store] saveCallRecord failed", {
      callId: input.callId,
      error,
    });
  }
}

export async function updateCallStatus(input: CallStatusUpdateInput): Promise<void> {
  const db = getServerFirestore();
  if (!db) {
    return;
  }

  const normalizedStatus = input.status.trim();

  try {
    await db.collection("calls").doc(input.callId).set(
      {
        call_id: input.callId,
        status: normalizedStatus,
        tenant_id: input.tenantId ?? null,
        customer_id: input.customerId ?? null,
        duration_seconds: input.durationSeconds ?? null,
        direction: input.direction ?? null,
        answered_by: input.answeredBy ?? null,
        updated_at: FieldValue.serverTimestamp(),
        ...(terminalStatuses.has(normalizedStatus)
          ? { ended_at: FieldValue.serverTimestamp() }
          : {}),
      },
      { merge: true }
    );
  } catch (error) {
    console.error("[call-store] updateCallStatus failed", {
      callId: input.callId,
      status: normalizedStatus,
      error,
    });
  }
}

export async function upsertCustomerRecord(input: CustomerRecordInput): Promise<string> {
  const db = getServerFirestore();
  const documentId = customerDocumentId(input);

  if (!db) {
    return documentId;
  }

  try {
    await db.collection("customers").doc(documentId).set(
      {
        customer_id: documentId,
        tenant_id: input.tenantId,
        phone: input.phone,
        name: input.name ?? null,
        source: input.source,
        updated_at: FieldValue.serverTimestamp(),
        created_at: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    console.error("[call-store] upsertCustomerRecord failed", {
      customerId: documentId,
      error,
    });
  }

  return documentId;
}

export async function createAlertRecord(input: AlertRecordInput): Promise<void> {
  const db = getServerFirestore();
  if (!db) {
    return;
  }

  try {
    await db.collection("alerts").add({
      call_id: input.callId,
      tenant_id: input.tenantId,
      type: input.type,
      message: input.message,
      created_at: FieldValue.serverTimestamp(),
    });
  } catch (error) {
    console.error("[call-store] createAlertRecord failed", {
      callId: input.callId,
      type: input.type,
      error,
    });
  }
}

export async function createComplianceAlertRecord(
  input: ComplianceAlertRecordInput
): Promise<void> {
  const db = getServerFirestore();
  if (!db) {
    return;
  }

  try {
    await db.collection("alerts").add({
      call_id: input.callId,
      tenant_id: input.tenantId,
      type: "compliance",
      score: input.score,
      category: input.category,
      summary: input.summary,
      transcript_excerpt: input.transcriptExcerpt ?? null,
      ai_provider: input.aiProvider ?? null,
      created_at: FieldValue.serverTimestamp(),
    });
  } catch (error) {
    console.error("[call-store] createComplianceAlertRecord failed", {
      callId: input.callId,
      error,
    });
  }
}
