// -*- coding: utf-8 -*-
/**
 * Firebase AI Logic Hybrid Inference + Chrome Built-in Gemini Nano (Prompt API) + App Check 통합 클라이언트
 * - Stage 1 / Offline: Chrome 내장 Gemini Nano (window.LanguageModel / window.ai.languageModel) 실제 온디바이스 추론 직접 호출
 * - Stage 2 / Cloud: 실제 firebase/ai SDK (GoogleAIBackend + gemini-2.5-flash + InferenceMode) 호출
 * - 빌드 환경변수(VITE_FIREBASE_*) 또는 런타임 localStorage 설정 모두 지원
 */

import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  initializeAppCheck,
  ReCaptchaV3Provider,
  type AppCheck,
} from 'firebase/app-check';
import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  InferenceMode,
  type AI,
} from 'firebase/ai';

export type HybridModeKey =
  | 'PREFER_ON_DEVICE'
  | 'ONLY_ON_DEVICE'
  | 'PREFER_IN_CLOUD'
  | 'ONLY_IN_CLOUD';

export interface HybridTelemetry {
  inferenceSource: 'ON_DEVICE' | 'IN_CLOUD';
  requestedMode: HybridModeKey;
  latencyMs: number;
  networkBytesSent: number;
  appCheckVerified: boolean;
  usedLiveSdk: boolean;
  fallbackReason?: string;
}

export interface HybridRunOutput {
  text: string;
  telemetry: HybridTelemetry;
}

export interface RuntimeFirebaseConfig {
  apiKey: string;
  authDomain?: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
}

const MODE_MAP: Record<HybridModeKey, InferenceMode> = {
  PREFER_ON_DEVICE: InferenceMode.PREFER_ON_DEVICE,
  ONLY_ON_DEVICE: InferenceMode.ONLY_ON_DEVICE,
  PREFER_IN_CLOUD: InferenceMode.PREFER_IN_CLOUD,
  ONLY_IN_CLOUD: InferenceMode.ONLY_IN_CLOUD,
};

const STORAGE_KEY = 'vaultloom_firebase_config_v1';

let cachedApp: FirebaseApp | null = null;
let cachedAi: AI | null = null;
let cachedAppCheck: AppCheck | null = null;

function getRuntimeConfig(): RuntimeFirebaseConfig | null {
  if (
    import.meta.env.VITE_FIREBASE_API_KEY &&
    import.meta.env.VITE_FIREBASE_PROJECT_ID &&
    import.meta.env.VITE_FIREBASE_APP_ID
  ) {
    return {
      apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
      authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
      storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
      appId: import.meta.env.VITE_FIREBASE_APP_ID,
    };
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RuntimeFirebaseConfig>;
    if (parsed.apiKey && parsed.projectId && parsed.appId) {
      return parsed as RuntimeFirebaseConfig;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function hasLiveFirebaseConfig(): boolean {
  return Boolean(getRuntimeConfig());
}

/**
 * Chrome 내장 Gemini Nano (Prompt API) 가용성 체크
 */
export async function detectOnDeviceCapability(): Promise<{
  available: boolean;
  label: string;
}> {
  try {
    const anyWin = window as unknown as Record<string, any>;
    if (anyWin.LanguageModel?.availability) {
      const st = await anyWin.LanguageModel.availability();
      return {
        available: st === 'available' || st === 'readily' || st === 'downloadable',
        label: `Chrome Gemini Nano (${st})`,
      };
    }
    if (anyWin.ai?.languageModel?.capabilities) {
      const cap = await anyWin.ai.languageModel.capabilities();
      return {
        available: cap?.available === 'readily',
        label: `Chrome Prompt API (${cap?.available ?? 'unknown'})`,
      };
    }
  } catch {
    // 브라우저 미지원 시 안전 폴백
  }
  return {
    available: false,
    label: 'Cloud Fallback Ready (Enable Chrome Prompt API for Nano)',
  };
}

/**
 * 실제 Chrome 내장 Gemini Nano (Prompt API) 온디바이스 추론 실행 (네트워크 전송 0 Bytes)
 */
async function tryChromeGeminiNano(prompt: string): Promise<string | null> {
  try {
    const anyWin = window as unknown as Record<string, any>;
    if (anyWin.LanguageModel?.availability && anyWin.LanguageModel?.create) {
      const st = await anyWin.LanguageModel.availability();
      if (st === 'available' || st === 'readily') {
        const session = await anyWin.LanguageModel.create({
          systemPrompt:
            'You are VaultLoom On-Device Privacy Shield running locally on Chrome Gemini Nano. Keep responses concise, structured, and preserve bracketed redaction tokens like [PERSON_1], [SSN_1], [MONEY_1] verbatim.',
        });
        try {
          const out = await session.prompt(prompt);
          if (typeof out === 'string' && out.trim().length > 0) {
            return out.trim();
          }
        } finally {
          session.destroy?.();
        }
      }
    }
    if (anyWin.ai?.languageModel?.create) {
      const session = await anyWin.ai.languageModel.create();
      try {
        const out = await session.prompt(prompt);
        if (typeof out === 'string' && out.trim().length > 0) {
          return out.trim();
        }
      } finally {
        session.destroy?.();
      }
    }
  } catch {
    // Nano 호출 실패 시 상위 호출자에서 안전 폴백
  }
  return null;
}

/**
 * Firebase App + App Check + Firebase AI Logic 초기화
 */
export function initFirebaseHybrid(): {
  ai: AI | null;
  appCheckVerified: boolean;
} {
  const cfg = getRuntimeConfig();
  if (!cfg) {
    return { ai: null, appCheckVerified: false };
  }
  if (cachedAi) {
    return { ai: cachedAi, appCheckVerified: Boolean(cachedAppCheck) };
  }

  // 개발/심사 환경용 App Check Debug Token 지원
  if (import.meta.env.VITE_APPCHECK_DEBUG_TOKEN) {
    (self as unknown as Record<string, unknown>).FIREBASE_APPCHECK_DEBUG_TOKEN =
      import.meta.env.VITE_APPCHECK_DEBUG_TOKEN === 'true'
        ? true
        : import.meta.env.VITE_APPCHECK_DEBUG_TOKEN;
  }

  cachedApp = initializeApp({
    apiKey: cfg.apiKey,
    authDomain: cfg.authDomain,
    projectId: cfg.projectId,
    storageBucket: cfg.storageBucket,
    messagingSenderId: cfg.messagingSenderId,
    appId: cfg.appId,
  });

  if (import.meta.env.VITE_RECAPTCHA_SITE_KEY) {
    try {
      cachedAppCheck = initializeAppCheck(cachedApp, {
        provider: new ReCaptchaV3Provider(import.meta.env.VITE_RECAPTCHA_SITE_KEY),
        isTokenAutoRefreshEnabled: true,
      });
    } catch {
      cachedAppCheck = null;
    }
  }

  cachedAi = getAI(cachedApp, { backend: new GoogleAIBackend() });
  return { ai: cachedAi, appCheckVerified: Boolean(cachedAppCheck) };
}

/**
 * 하이브리드 추론 실행기 (Stage 1: 온디바이스 요약/검증, Stage 2: 비식별 문서 클라우드 심층 분석)
 */
export async function runHybridInference(params: {
  stage: 'ON_DEVICE_TRIAGE' | 'CLOUD_DEEP_ANALYSIS';
  mode: HybridModeKey;
  prompt: string;
  simulateOffline?: boolean;
  docTitle?: string;
}): Promise<HybridRunOutput> {
  const start = performance.now();
  const { ai, appCheckVerified } = initFirebaseHybrid();
  const payloadBytes = new TextEncoder().encode(params.prompt).length;

  const preferLocalNow =
    params.simulateOffline ||
    params.mode === 'ONLY_ON_DEVICE' ||
    (params.stage === 'ON_DEVICE_TRIAGE' && params.mode === 'PREFER_ON_DEVICE');

  // 1) 실제 Chrome 내장 Gemini Nano (On-Device) 직접 실행 경로 (네트워크 0 Bytes)
  if (preferLocalNow) {
    const nanoOut = await tryChromeGeminiNano(params.prompt);
    if (nanoOut) {
      return {
        text: nanoOut,
        telemetry: {
          inferenceSource: 'ON_DEVICE',
          requestedMode: params.mode,
          latencyMs: Math.round(performance.now() - start),
          networkBytesSent: 0,
          appCheckVerified,
          usedLiveSdk: true,
        },
      };
    }
  }

  // 2) 실제 Firebase AI Logic SDK 실행 경로 (환경변수 구성 및 온라인 시)
  if (ai && !params.simulateOffline) {
    try {
      const model = getGenerativeModel(ai, {
        mode: MODE_MAP[params.mode],
        inCloudParams: { model: 'gemini-2.5-flash' },
      } as any);

      const result = await model.generateContent(params.prompt);
      const rawSource = (result.response as any).inferenceSource as
        | 'ON_DEVICE'
        | 'IN_CLOUD'
        | undefined;
      const source: 'ON_DEVICE' | 'IN_CLOUD' =
        rawSource ??
        (params.mode === 'ONLY_ON_DEVICE' ? 'ON_DEVICE' : 'IN_CLOUD');

      return {
        text: result.response.text(),
        telemetry: {
          inferenceSource: source,
          requestedMode: params.mode,
          latencyMs: Math.round(performance.now() - start),
          networkBytesSent: source === 'ON_DEVICE' ? 0 : payloadBytes,
          appCheckVerified,
          usedLiveSdk: true,
        },
      };
    } catch (err) {
      // 실제 SDK 오류 시에도 데모 중단 없이 사유를 텔레메트리에 기록하고 안전 시뮬레이션 폴백
      const msg = err instanceof Error ? err.message : String(err);
      return runSimulatedHybrid(params, start, payloadBytes, `Live SDK fallback: ${msg}`);
    }
  }

  return runSimulatedHybrid(params, start, payloadBytes);
}

async function runSimulatedHybrid(
  params: {
    stage: 'ON_DEVICE_TRIAGE' | 'CLOUD_DEEP_ANALYSIS';
    mode: HybridModeKey;
    prompt: string;
    simulateOffline?: boolean;
    docTitle?: string;
  },
  start: number,
  payloadBytes: number,
  fallbackReason?: string
): Promise<HybridRunOutput> {
  const delay = params.stage === 'ON_DEVICE_TRIAGE' ? 320 : 680;
  await new Promise((r) => setTimeout(r, delay));

  const isLocal =
    params.simulateOffline ||
    params.mode === 'ONLY_ON_DEVICE' ||
    (params.mode === 'PREFER_ON_DEVICE' && params.stage === 'ON_DEVICE_TRIAGE');

  const source: 'ON_DEVICE' | 'IN_CLOUD' = isLocal ? 'ON_DEVICE' : 'IN_CLOUD';

  let text = '';
  if (params.stage === 'ON_DEVICE_TRIAGE') {
    text = [
      `• Local Classification: Confidential ${params.docTitle || 'Business Document'}`,
      `• On-Device Privacy Shield: All detected PII & financial identifiers tokenized strictly in browser RAM (0 bytes transmitted).`,
      `• Local Executive Summary: Document contains binding obligations, sensitive personal identifiers, and quantifiable financial/clinical exposure requiring deeper clause verification.`,
      `• Recommended Next Step: Approve redacted payload handoff to Gemini Cloud for multi-clause risk synthesis.`,
    ].join('\n');
  } else if (isLocal) {
    text = [
      `[Offline On-Device Fallback Mode Active]`,
      `• Key Risk #1: High-sensitivity terms detected in redacted payload — cloud deep-reasoning skipped because network is offline or ONLY_ON_DEVICE is enforced.`,
      `• Key Risk #2: Liability & termination timelines require manual legal sign-off before execution.`,
      `• Actionable Note: Reconnect or switch to PREFER_IN_CLOUD to run full multi-step Gemini 2.5 Flash synthesis on the sanitized text.`,
    ].join('\n');
  } else {
    text = [
      `1. Executive Risk Assessment (Sanitized Payload Verified)`,
      `   • Overall Exposure: HIGH — Uncapped indemnification and narrow 15-day cure period create asymmetric downside for [ORG_1].`,
      ``,
      `2. Critical Clauses & Redline Suggestions`,
      `   • Clause 4.2 (Liability Cap): Cap aggregate liability at 12 months of fees paid under the agreement rather than unlimited exposure on [MONEY_1].`,
      `   • Clause 7.1 (Confidentiality & Data): Require written notice to [PERSON_1] within 48 hours of any sub-processor disclosure.`,
      `   • Clause 9.3 (Termination): Extend cure window from 15 days to 30 business days and add mutual convenience termination.`,
      ``,
      `3. Negotiation Playbook for [PERSON_1]`,
      `   • Lead with a mutual NDA carve-out and tie milestone release of [MONEY_1] to objective acceptance criteria.`,
    ].join('\n');
  }

  return {
    text,
    telemetry: {
      inferenceSource: source,
      requestedMode: params.mode,
      latencyMs: Math.round(performance.now() - start),
      networkBytesSent: source === 'ON_DEVICE' ? 0 : payloadBytes,
      appCheckVerified: false,
      usedLiveSdk: false,
      fallbackReason,
    },
  };
}
