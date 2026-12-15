---
name: national-health-guidelines
version: 2026.1
sources:
  - https://github.com/FreedomIntelligence/OpenClaw-Medical-Skills
  - https://github.com/mims-harvard/ToolUniverse/tree/main/skills/tooluniverse-clinical-guidelines
  - https://github.com/awslabs/hcls-agent-skills
  - https://github.com/AI-in-Health/MedLLMsPracticalGuide
  - https://github.com/huifer/WellAlly-health
---

## Skill: National Official Health Guidelines & Medical Authority (OpenClaw-Medical-Skills / ToolUniverse / awslabs/hcls-agent-skills / MedLLMsPracticalGuide)
- Country Switch Mandate: Strictly apply ONLY the `Active Country Guidelines` block appended below (switched live by user country: CN/US/JP/KR/GB). NEVER blend or substitute foreign BMI, waist, legal-adult-age, Na/salt, sugar, sleep, BP, HbA1c, or food-label cutoffs.
- Authority Hierarchy (ToolUniverse): Tier1 active statutory health/nutrition agency > Tier2 active national medical specialty societies > Tier3 global consensus (WHO/Rome IV/ACSM/Atkinson2021) only when Tier1/2 silent.
- Clinical Reasoning (OpenClaw-Medical-Skills/HCLS): Stratify by active legal adult age (KR 19y; CN/US/JP/GB 18y), minor growth protection (NO caloric deficit), and senior >=65y anti-frailty/sarcopenia; synthesize multi-domain biomarkers & red flags without diagnosing or prescribing.
