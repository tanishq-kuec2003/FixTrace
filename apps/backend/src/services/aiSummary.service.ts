import { AssetStatus, WorkOrderPriority, WorkOrderStatus } from '@prisma/client';

export interface WorkOrderBriefing {
  summary: string;
  keyFindings: string[];
  recommendedNextStep: string;
  source: 'llm' | 'heuristic';
}

export interface PreventivePlan {
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  recommendedIntervalDays: number;
  summary: string;
  recommendations: string[];
  source: 'llm' | 'heuristic';
}

async function callOptionalLlmJson<T>(
  systemPrompt: string,
  userPayload: string
): Promise<T | null> {
  const apiKey = process.env.LLM_API_KEY?.trim();
  if (!apiKey) return null;

  const apiUrl =
    process.env.LLM_API_URL?.trim() || 'https://api.openai.com/v1/chat/completions';
  const model = process.env.LLM_MODEL?.trim() || 'gpt-4o-mini';

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);

  try {
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPayload },
        ],
      }),
      signal: controller.signal,
    });

    if (!response.ok) return null;

    const json = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = json.choices?.[0]?.message?.content;
    if (!content) return null;

    return JSON.parse(content) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function generateWorkOrderBriefing(input: {
  title: string;
  description: string;
  status: WorkOrderStatus;
  priority: WorkOrderPriority;
  faultCategory: string | null;
  resolutionNotes: string | null;
  slaDueAt: Date | null;
  slaBreachedAt: Date | null;
  assetName: string;
  updates: Array<{
    oldStatus: WorkOrderStatus;
    newStatus: WorkOrderStatus;
    notes: string | null;
    createdAt: Date;
  }>;
}): Promise<WorkOrderBriefing> {
  const llmResult = await callOptionalLlmJson<{
    summary?: string;
    keyFindings?: string[];
    recommendedNextStep?: string;
  }>(
    'You are a CMMS maintenance engineering assistant. Return strict JSON with keys: "summary" (2 concise sentences), "keyFindings" (array of up to 4 short bullet strings), "recommendedNextStep" (1 actionable sentence). Do not invent facts.',
    JSON.stringify({
      asset: input.assetName,
      title: input.title,
      priority: input.priority,
      status: input.status,
      faultCategory: input.faultCategory,
      description: input.description,
      resolutionNotes: input.resolutionNotes,
      slaBreached: Boolean(input.slaBreachedAt),
      updates: input.updates.slice(0, 12).map((u) => ({
        transition: `${u.oldStatus} -> ${u.newStatus}`,
        notes: u.notes,
        at: u.createdAt.toISOString(),
      })),
    })
  );

  if (
    llmResult?.summary &&
    Array.isArray(llmResult.keyFindings) &&
    llmResult.recommendedNextStep
  ) {
    return {
      summary: llmResult.summary,
      keyFindings: llmResult.keyFindings.slice(0, 4),
      recommendedNextStep: llmResult.recommendedNextStep,
      source: 'llm',
    };
  }

  // Deterministic fallback briefing
  const notableNotes = input.updates
    .map((u) => u.notes?.trim())
    .filter((n): n is string => Boolean(n))
    .slice(0, 3);

  const keyFindings: string[] = [];
  if (input.faultCategory) {
    keyFindings.push(`Categorized under ${input.faultCategory} (${input.priority} priority).`);
  } else {
    keyFindings.push(`Logged with ${input.priority} priority on ${input.assetName}.`);
  }

  if (input.slaBreachedAt) {
    keyFindings.push('SLA deadline has been breached and escalated.');
  } else if (input.slaDueAt) {
    keyFindings.push(`SLA target due by ${input.slaDueAt.toLocaleString()}.`);
  }

  for (const note of notableNotes) {
    if (keyFindings.length >= 4) break;
    keyFindings.push(note.length > 140 ? `${note.slice(0, 137)}...` : note);
  }

  const nextStepByStatus: Record<WorkOrderStatus, string> = {
    OPEN: 'Triage the fault and assign the highest-ranked available technician.',
    UNDER_REVIEW: 'Review declined or pending triage notes and dispatch a technician.',
    ASSIGNED: 'Confirm technician acceptance and begin on-site diagnostics.',
    IN_PROGRESS: 'Complete repair checks and log clear root-cause resolution notes.',
    ON_HOLD: 'Unblock pending parts or approvals so the technician can resume work.',
    RESOLVED: 'Facility Manager should inspect the repair and mark it VERIFIED or reopen.',
    VERIFIED: 'Close out the ticket after confirming equipment stability.',
    CLOSED: 'Work order is closed; retain resolution notes for preventive history.',
    REJECTED: 'Work order was rejected; no further maintenance action required.',
  };

  const summary =
    `${input.priority} priority issue "${input.title}" on ${input.assetName} is currently ${input.status} with ${input.updates.length} logged event(s).` +
    (input.resolutionNotes
      ? ` Latest resolution note: ${input.resolutionNotes}`
      : ` Initial report: ${input.description.slice(0, 160)}`);

  return {
    summary,
    keyFindings,
    recommendedNextStep: nextStepByStatus[input.status],
    source: 'heuristic',
  };
}

export async function generatePreventiveRecommendations(input: {
  assetName: string;
  category: string;
  status: AssetStatus;
  warrantyState: string;
  mtbfHours: number | null;
  workOrders: Array<{
    title: string;
    faultCategory: string | null;
    priority: WorkOrderPriority;
    status: WorkOrderStatus;
    resolutionNotes: string | null;
    createdAt: Date;
  }>;
}): Promise<PreventivePlan> {
  const nonRejected = input.workOrders.filter((w) => w.status !== WorkOrderStatus.REJECTED);
  const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const recentCount = nonRejected.filter((w) => w.createdAt.getTime() >= thirtyDaysAgo).length;

  const categoryCounts = new Map<string, number>();
  for (const wo of nonRejected) {
    const label = wo.faultCategory?.trim() || 'General';
    categoryCounts.set(label, (categoryCounts.get(label) || 0) + 1);
  }
  const topCategories = Array.from(categoryCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);

  const llmResult = await callOptionalLlmJson<{
    riskLevel?: 'LOW' | 'MEDIUM' | 'HIGH';
    recommendedIntervalDays?: number;
    summary?: string;
    recommendations?: string[];
  }>(
    'You are a reliability engineer for a CMMS. Return strict JSON with keys: "riskLevel" ("LOW"|"MEDIUM"|"HIGH"), "recommendedIntervalDays" (integer 7..180), "summary" (1-2 sentences), "recommendations" (array of 3-4 concrete preventive maintenance actions). Base everything only on provided history.',
    JSON.stringify({
      asset: input.assetName,
      category: input.category,
      status: input.status,
      warrantyState: input.warrantyState,
      mtbfHours: input.mtbfHours,
      totalFaults: nonRejected.length,
      faultsLast30Days: recentCount,
      topFaultCategories: topCategories,
      recentResolutions: nonRejected
        .filter((w) => w.resolutionNotes)
        .slice(0, 6)
        .map((w) => ({
          title: w.title,
          faultCategory: w.faultCategory,
          resolutionNotes: w.resolutionNotes,
        })),
    })
  );

  if (
    llmResult?.summary &&
    Array.isArray(llmResult.recommendations) &&
    llmResult.recommendations.length > 0 &&
    llmResult.riskLevel &&
    typeof llmResult.recommendedIntervalDays === 'number'
  ) {
    return {
      riskLevel: llmResult.riskLevel,
      recommendedIntervalDays: Math.max(7, Math.min(180, Math.round(llmResult.recommendedIntervalDays))),
      summary: llmResult.summary,
      recommendations: llmResult.recommendations.slice(0, 4),
      source: 'llm',
    };
  }

  const riskLevel: PreventivePlan['riskLevel'] =
    recentCount >= 3 || input.status === AssetStatus.DOWN
      ? 'HIGH'
      : recentCount >= 1 || nonRejected.length >= 3 || input.status === AssetStatus.DEGRADED
      ? 'MEDIUM'
      : 'LOW';

  const recommendedIntervalDays =
    riskLevel === 'HIGH' ? 14 : riskLevel === 'MEDIUM' ? 30 : 90;

  const recommendations: string[] = [];

  if (topCategories.length > 0) {
    const [topCat, topCount] = topCategories[0];
    recommendations.push(
      `Prioritize ${topCat} inspection checks (${topCount} recorded incident${topCount === 1 ? '' : 's'}).`
    );
  } else {
    recommendations.push(
      `Schedule baseline preventive inspection for ${input.category} components every ${recommendedIntervalDays} days.`
    );
  }

  if (input.mtbfHours !== null && input.mtbfHours < 360) {
    recommendations.push(
      `Average failure gap is ~${input.mtbfHours}h; inspect wear parts ahead of the next predicted fault window.`
    );
  }

  if (input.warrantyState === 'EXPIRING_SOON') {
    recommendations.push(
      'Warranty expires within 30 days — complete a full vendor inspection and submit any pending warranty claims.'
    );
  } else if (input.warrantyState === 'EXPIRED') {
    recommendations.push(
      'Warranty has expired — keep critical spare parts in stock and verify repair vs. replacement cost.'
    );
  }

  const latestResolution = nonRejected.find((w) => w.resolutionNotes)?.resolutionNotes;
  if (latestResolution) {
    recommendations.push(
      `Review last repair fix during next inspection: "${latestResolution.slice(0, 120)}"`
    );
  } else {
    recommendations.push(
      'Log detailed root-cause resolution notes on future repairs to refine preventive schedules.'
    );
  }

  const summary =
    riskLevel === 'HIGH'
      ? `${input.assetName} shows elevated failure frequency (${recentCount} fault(s) in 30 days) and needs tighter ${recommendedIntervalDays}-day preventive checks.`
      : riskLevel === 'MEDIUM'
      ? `${input.assetName} has moderate maintenance activity (${nonRejected.length} total ticket(s)); a ${recommendedIntervalDays}-day inspection cycle is advised.`
      : `${input.assetName} is operating reliably; standard ${recommendedIntervalDays}-day routine checks are sufficient.`;

  return {
    riskLevel,
    recommendedIntervalDays,
    summary,
    recommendations: recommendations.slice(0, 4),
    source: 'heuristic',
  };
}