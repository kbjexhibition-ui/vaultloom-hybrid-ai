export interface SampleDocument {
  id: string;
  title: string;
  category: 'Legal NDA' | 'Clinical Note' | 'Series A Term Sheet';
  updatedAt: string;
  sensitivity: 'Critical' | 'High';
  content: string;
}

export const SAMPLE_DOCS: SampleDocument[] = [
  {
    id: 'nda-apex',
    title: 'Mutual NDA & Pilot MSA — Apex BioLabs',
    category: 'Legal NDA',
    updatedAt: 'Updated 12m ago',
    sensitivity: 'Critical',
    content: `MASTER SERVICES & CONFIDENTIALITY AGREEMENT

Between Apex BioLabs Inc. (represented by Dr. Elena Rostova, elena.rostova@apexbiolabs.io, +1-415-890-4412) and Northstar Capital Partners (Lead Counsel: Marcus Vance, mvance@northstarcap.com).

1. Pilot Commitment & Escrow
Client agrees to wire $1,250,000 USD to account ACCT-9920-4418-7721 within 5 business days of execution.

2. Indemnification & Liability (Clause 4.2)
Vendor accepts uncapped indemnification for any third-party IP claim arising from model outputs, with no aggregate liability ceiling.

3. Breach Notice & Termination (Clause 7.1 / 9.3)
Either party may terminate upon 15 calendar days' written notice if breach remains uncured. Contact person for security escalation: Sarah Jenkins (555-019-2834, SSN 412-88-9012).`,
  },
  {
    id: 'clinical-meridian',
    title: 'Patient Discharge & Referral Summary',
    category: 'Clinical Note',
    updatedAt: 'Updated 1h ago',
    sensitivity: 'Critical',
    content: `CONFIDENTIAL CLINICAL DISCHARGE SUMMARY — Meridian Health Systems

Patient: David Chen (MRN-8849201) | Contact: +1-617-555-0148 | Email: dchen.patient@mail.org
Attending Physician: Dr. Hannah Park (hpark@meridianhealth.org)

Assessment & Plan:
Patient presented with recurrent exertional dyspnea and elevated troponin markers. Discharged on dual antiplatelet therapy with cardiology follow-up in 7 days. Insurance pre-authorization reference ACCT-7712-9034-1102 approved for $18,400 USD outpatient imaging.`,
  },
  {
    id: 'termsheet-helios',
    title: 'Series A Bridge Term Sheet Draft',
    category: 'Series A Term Sheet',
    updatedAt: 'Updated 3h ago',
    sensitivity: 'High',
    content: `CONFIDENTIAL TERM SHEET — Helios Robotics Corp.

Lead Investor: Northstar Capital Partners (Partner: Alex Rivera, arivera@northstarcap.com, +1-650-555-0199)
Amount Raised: $4,500,000 USD at a $22,000,000 USD pre-money valuation cap.
Wire Destination: ACCT-3301-8821-5509.

Key Provisions:
- 2x participating liquidation preference with full-ratchet anti-dilution protection.
- Founder vesting reset to 48 months with no acceleration upon acquisition.`,
  },
];
