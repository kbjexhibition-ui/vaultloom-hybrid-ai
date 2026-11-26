# VaultLoom — Hybrid Privacy AI Workspace

> Built for **Google #BuildHybridAI 2026** (Firebase AI Logic + Chrome Built-in Gemini Nano + Firebase App Check)

## Why Hybrid Inference?
Legal teams, clinicians, and founders cannot paste raw NDAs, patient records, or term sheets into cloud LLMs without leaking PII and confidential identifiers. Conversely, small on-device models excel at fast, zero-byte local triage and redaction, while cloud Gemini models excel at multi-clause legal reasoning and negotiation synthesis.

**VaultLoom** solves this with a **2-Stage Hybrid Privacy Pipeline** powered by **Firebase AI Logic (`firebase/ai`)**:

1. **Stage 1 — Local On-Device Shield & Triage (`InferenceMode.PREFER_ON_DEVICE` / `ONLY_ON_DEVICE`)**
   - Tokenizes PII (names, emails, SSNs/MRNs, bank accounts, deal values) strictly inside browser memory (`0 bytes` sent over the network).
   - Runs fast local classification and summary via Chrome's built-in **Gemini Nano** through Firebase AI Logic.
2. **Stage 2 — Sanitized Cloud Deep Synthesis (`InferenceMode.PREFER_IN_CLOUD`)**
   - Sends **only the tokenized, cloud-safe payload** (e.g., `[PERSON_1]`, `[ORG_1]`, `[MONEY_1]`) after explicit user approval to **Gemini 2.5 Flash** via Firebase AI Logic + **Firebase App Check**.
   - Automatically falls back to **On-Device Gemini Nano** when offline.
3. **Stage 3 — Local Re-hydration**
   - Restores original names and figures strictly in local browser memory so the user gets an actionable, ready-to-use analysis without ever exposing raw secrets to the cloud.

## Quick Start
```bash
npm install
cp .env.example .env.local   # Add your Firebase project & App Check keys
npm run dev
```

## Tech Stack
- **Firebase AI Logic (`firebase/ai`)**: `getAI`, `GoogleAIBackend`, `getGenerativeModel`, `InferenceMode` (`PREFER_ON_DEVICE`, `ONLY_ON_DEVICE`, `PREFER_IN_CLOUD`, `ONLY_IN_CLOUD`), `result.response.inferenceSource`
- **Firebase App Check (`firebase/app-check`)**: `ReCaptchaV3Provider` + Debug Token support
- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS v4
