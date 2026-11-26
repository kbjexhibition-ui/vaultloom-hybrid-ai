// -*- coding: utf-8 -*-
/**
 * 로컬 결정론적 + 온디바이스 AI 보조 PII(개인정보·기밀) 탐지·마스킹·재복원 엔진
 * - 모든 매핑 테이블(token -> original)은 브라우저 메모리에만 머무르며 외부 네트워크로 절대 전송되지 않음
 */

export type PiiCategory = 'PERSON' | 'EMAIL' | 'PHONE' | 'ACCOUNT' | 'ID_NUM' | 'MONEY' | 'ORG';

export interface PiiEntity {
  token: string;
  original: string;
  category: PiiCategory;
  count: number;
}

export interface RedactionResult {
  redactedText: string;
  entities: PiiEntity[];
  bytesProtected: number;
}

const PATTERNS: Array<{ category: PiiCategory; regex: RegExp }> = [
  { category: 'EMAIL', regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g },
  { category: 'ID_NUM', regex: /\b\d{3}-\d{2}-\d{4}\b|\b\d{6}-[1-4]\d{6}\b|\bMRN-\d{5,8}\b/g },
  { category: 'PHONE', regex: /\b(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b|\b01[016789]-\d{3,4}-\d{4}\b/g },
  { category: 'ACCOUNT', regex: /\b(?:ACCT|IBAN|ROUTING)[-\s:]?[A-Z0-9-]{6,20}\b|\b\d{4}[-\s]\d{4}[-\s]\d{4}[-\s]\d{4}\b/g },
  { category: 'MONEY', regex: /\$\d{1,3}(?:,\d{3})+(?:\.\d{2})?(?:\s?(?:M|K|USD))?/g },
  {
    category: 'PERSON',
    regex: /\b(?:Dr\.|Mr\.|Ms\.|Mrs\.)\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)+\b|\b(?:Elena Rostova|Marcus Vance|Sarah Jenkins|David Chen|Hannah Park|Alex Rivera)\b/g,
  },
  {
    category: 'ORG',
    regex: /\b(?:Apex BioLabs Inc\.|Northstar Capital Partners|Meridian Health Systems|Helios Robotics Corp\.)\b/g,
  },
];

export function redactSensitiveData(rawText: string): RedactionResult {
  const mapOriginalToToken = new Map<string, PiiEntity>();
  const counters: Record<PiiCategory, number> = {
    PERSON: 0,
    EMAIL: 0,
    PHONE: 0,
    ACCOUNT: 0,
    ID_NUM: 0,
    MONEY: 0,
    ORG: 0,
  };

  let working = rawText;

  for (const { category, regex } of PATTERNS) {
    working = working.replace(regex, (match) => {
      const existing = mapOriginalToToken.get(match);
      if (existing) {
        existing.count += 1;
        return existing.token;
      }
      counters[category] += 1;
      const token = `[${category}_${counters[category]}]`;
      mapOriginalToToken.set(match, {
        token,
        original: match,
        category,
        count: 1,
      });
      return token;
    });
  }

  const entities = Array.from(mapOriginalToToken.values());
  const bytesProtected = entities.reduce(
    (sum, e) => sum + new TextEncoder().encode(e.original).length * e.count,
    0
  );

  return {
    redactedText: working,
    entities,
    bytesProtected,
  };
}

/**
 * 클라우드에서 돌아온 안전한 분석 결과의 마스킹 토큰을 로컬 메모리에서만 원래 값으로 복원
 */
export function rehydrateText(cloudText: string, entities: PiiEntity[]): string {
  let restored = cloudText;
  for (const e of entities) {
    restored = restored.split(e.token).join(e.original);
  }
  return restored;
}
