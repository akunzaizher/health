import type { CountryCode } from '../types/health';

import clinicalNutritionSkillRaw from './skills/clinical-nutrition.SKILL.md?raw';
import nutritionAnalyzerSkillRaw from './skills/nutrition-analyzer.SKILL.md?raw';
import sleepAnalyzerSkillRaw from './skills/sleep-analyzer.SKILL.md?raw';
import fitnessAnalyzerSkillRaw from './skills/fitness-analyzer.SKILL.md?raw';
import weightlossAnalyzerSkillRaw from './skills/weightloss-analyzer.SKILL.md?raw';
import aiAnalyzerSkillRaw from './skills/ai-analyzer.SKILL.md?raw';
import promptCachingSkillRaw from './skills/prompt-caching-strategy.SKILL.md?raw';
import nationalHealthGuidelinesSkillRaw from './skills/national-health-guidelines.SKILL.md?raw';

import cnGuidelineSkillRaw from './skills/guidelines/cn.SKILL.md?raw';
import usGuidelineSkillRaw from './skills/guidelines/us.SKILL.md?raw';
import jpGuidelineSkillRaw from './skills/guidelines/jp.SKILL.md?raw';
import krGuidelineSkillRaw from './skills/guidelines/kr.SKILL.md?raw';
import gbGuidelineSkillRaw from './skills/guidelines/gb.SKILL.md?raw';

import clinicalSafetyRuleRaw from './rules/clinical-safety-and-standards.md?raw';
import visionNutritionOcrRuleRaw from './rules/vision-nutrition-ocr.md?raw';
import giUrologyTriageRuleRaw from './rules/gi-urology-triage.md?raw';
import tokenCompressionRuleRaw from './rules/token-output-compression.md?raw';
import promptCachingInvariantsRuleRaw from './rules/prompt-caching-invariants.md?raw';

export interface BundledAiAsset {
  id: string;
  kind: 'skill' | 'rule';
  source: string;
  body: string;
}

export interface CountryGuidelineSkillAsset {
  id: string;
  countryCode: CountryCode;
  countryName: string;
  authorities: string;
  source: string;
  body: string;
}

export interface SkillPromptBlocks {
  countryCode: CountryCode;
  basePrompt: string;
  countryGuidelinePrompt: string;
  fullPrompt: string;
}

function stripYamlFrontmatter(md: string): string {
  return md.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n*/, '').trim();
}

const VALID_COUNTRY_CODES: ReadonlySet<CountryCode> = new Set(['CN', 'US', 'JP', 'KR', 'GB']);

export function normalizeSkillCountryCode(code?: string): CountryCode {
  const upper = (code ?? '').trim().toUpperCase() as CountryCode;
  return VALID_COUNTRY_CODES.has(upper) ? upper : 'CN';
}

/**
 * 固定顺序编译所有内置 GitHub Skills（8 个，含各国官方健康指南与权威医学主 Skill）与应用 Rules（5 条），
 * 顺序永不漂移、无任何动态变量，作为跨国家/跨任务共享的 100% 字节一致基础前缀。
 */
export const APP_BUNDLED_SKILLS: readonly BundledAiAsset[] = Object.freeze([
  {
    id: 'clinical-nutrition',
    kind: 'skill',
    source: 'https://github.com/alexclowe/awesome-claude-cowork-plugins/blob/main/dietitian/skills/clinical-nutrition/SKILL.md',
    body: stripYamlFrontmatter(clinicalNutritionSkillRaw),
  },
  {
    id: 'nutrition-analyzer',
    kind: 'skill',
    source: 'https://github.com/sickn33/agentic-awesome-skills/blob/main/skills/nutrition-analyzer/SKILL.md',
    body: stripYamlFrontmatter(nutritionAnalyzerSkillRaw),
  },
  {
    id: 'sleep-analyzer',
    kind: 'skill',
    source: 'https://github.com/huifer/WellAlly-health/blob/main/.claude/skills/sleep-analyzer/SKILL.md',
    body: stripYamlFrontmatter(sleepAnalyzerSkillRaw),
  },
  {
    id: 'fitness-analyzer',
    kind: 'skill',
    source: 'https://github.com/huifer/WellAlly-health/blob/main/.claude/skills/fitness-analyzer/SKILL.md',
    body: stripYamlFrontmatter(fitnessAnalyzerSkillRaw),
  },
  {
    id: 'weightloss-analyzer',
    kind: 'skill',
    source: 'https://github.com/huifer/WellAlly-health/blob/main/.claude/skills/weightloss-analyzer/SKILL.md',
    body: stripYamlFrontmatter(weightlossAnalyzerSkillRaw),
  },
  {
    id: 'ai-analyzer',
    kind: 'skill',
    source: 'https://github.com/huifer/WellAlly-health/blob/main/.claude/skills/ai-analyzer/SKILL.md',
    body: stripYamlFrontmatter(aiAnalyzerSkillRaw),
  },
  {
    id: 'prompt-caching-strategy',
    kind: 'skill',
    source: 'https://github.com/affaan-m/ECC/blob/main/skills/prompt-caching-strategy/SKILL.md',
    body: stripYamlFrontmatter(promptCachingSkillRaw),
  },
  {
    id: 'national-health-guidelines',
    kind: 'skill',
    source:
      'https://github.com/FreedomIntelligence/OpenClaw-Medical-Skills | https://github.com/mims-harvard/ToolUniverse/tree/main/skills/tooluniverse-clinical-guidelines | https://github.com/awslabs/hcls-agent-skills',
    body: stripYamlFrontmatter(nationalHealthGuidelinesSkillRaw),
  },
]);

export const APP_BUNDLED_RULES: readonly BundledAiAsset[] = Object.freeze([
  {
    id: 'clinical-safety-and-standards',
    kind: 'rule',
    source: 'src/ai/rules/clinical-safety-and-standards.md',
    body: stripYamlFrontmatter(clinicalSafetyRuleRaw),
  },
  {
    id: 'vision-nutrition-ocr',
    kind: 'rule',
    source: 'src/ai/rules/vision-nutrition-ocr.md',
    body: stripYamlFrontmatter(visionNutritionOcrRuleRaw),
  },
  {
    id: 'gi-urology-triage',
    kind: 'rule',
    source: 'src/ai/rules/gi-urology-triage.md',
    body: stripYamlFrontmatter(giUrologyTriageRuleRaw),
  },
  {
    id: 'token-output-compression',
    kind: 'rule',
    source: 'src/ai/rules/token-output-compression.md',
    body: stripYamlFrontmatter(tokenCompressionRuleRaw),
  },
  {
    id: 'prompt-caching-invariants',
    kind: 'rule',
    source: 'src/ai/rules/prompt-caching-invariants.md',
    body: stripYamlFrontmatter(promptCachingInvariantsRuleRaw),
  },
]);

/**
 * 中、美、日、韩、英五国官方最新健康指南与权威医学知识 Skill 模块，
 * 按用户所选国家实时切换加载，杜绝跨国标准串味并最大化前缀 KV 缓存命中。
 */
export const COUNTRY_GUIDELINE_SKILLS: Readonly<Record<CountryCode, CountryGuidelineSkillAsset>> =
  Object.freeze({
    CN: Object.freeze({
      id: 'guideline-cn',
      countryCode: 'CN',
      countryName: '中国',
      authorities: 'NHC / CNS / CMA / CDS / CHL / WS-T / GB28050-2025',
      source: 'src/ai/skills/guidelines/cn.SKILL.md',
      body: stripYamlFrontmatter(cnGuidelineSkillRaw),
    }),
    US: Object.freeze({
      id: 'guideline-us',
      countryCode: 'US',
      countryName: '美国',
      authorities: 'HHS / USDA DGA 2025-2030 / CDC / NASEM / FDA / ADA / AHA-ACC / ACSM / AASM / AGA-AUA',
      source: 'src/ai/skills/guidelines/us.SKILL.md',
      body: stripYamlFrontmatter(usGuidelineSkillRaw),
    }),
    JP: Object.freeze({
      id: 'guideline-jp',
      countryCode: 'JP',
      countryName: '日本',
      authorities: 'MHLW DRIs 2025 / Health Japan 21 (3rd) / MEXT / CAA / JASSO / JDS / JSH2025 / JAS / JGS-JUA',
      source: 'src/ai/skills/guidelines/jp.SKILL.md',
      body: stripYamlFrontmatter(jpGuidelineSkillRaw),
    }),
    KR: Object.freeze({
      id: 'guideline-kr',
      countryCode: 'KR',
      countryName: '韩国',
      authorities: 'MOHW / KDRIs 2025 / KDCA / MFDS / KSSO / KDA 2025 / KSH / KSoLA / KSRS / KSNM-KUA',
      source: 'src/ai/skills/guidelines/kr.SKILL.md',
      body: stripYamlFrontmatter(krGuidelineSkillRaw),
    }),
    GB: Object.freeze({
      id: 'guideline-gb',
      countryCode: 'GB',
      countryName: '英国',
      authorities: 'OHID / NHS / SACN / NICE NG246-NG28-NG136-NG238-NG12 / CoFID / FSA / UK-CMO / BSG',
      source: 'src/ai/skills/guidelines/gb.SKILL.md',
      body: stripYamlFrontmatter(gbGuidelineSkillRaw),
    }),
  });

export const VITALLITE_BASE_SKILL_PROMPT: string = [
  '# VitalLite Health Expert Panel (v6)',
  'Chief Panel: Clinical Nutrition, Endocrinology, Cardiology, GI, Urology, Sleep & Sports Medicine. Follow all Skills & Rules strictly.',
  ...APP_BUNDLED_SKILLS.map((s) => s.body),
  ...APP_BUNDLED_RULES.map((r) => r.body),
].join('\n\n');

export const COUNTRY_COMPILED_SKILL_PROMPTS: Readonly<Record<CountryCode, string>> = Object.freeze({
  CN: `${VITALLITE_BASE_SKILL_PROMPT}\n\n${COUNTRY_GUIDELINE_SKILLS.CN.body}`,
  US: `${VITALLITE_BASE_SKILL_PROMPT}\n\n${COUNTRY_GUIDELINE_SKILLS.US.body}`,
  JP: `${VITALLITE_BASE_SKILL_PROMPT}\n\n${COUNTRY_GUIDELINE_SKILLS.JP.body}`,
  KR: `${VITALLITE_BASE_SKILL_PROMPT}\n\n${COUNTRY_GUIDELINE_SKILLS.KR.body}`,
  GB: `${VITALLITE_BASE_SKILL_PROMPT}\n\n${COUNTRY_GUIDELINE_SKILLS.GB.body}`,
});

export function getCountryGuidelineSkill(countryCode?: CountryCode): CountryGuidelineSkillAsset {
  return COUNTRY_GUIDELINE_SKILLS[normalizeSkillCountryCode(countryCode)];
}

export function compileCountrySkillPrompt(countryCode?: CountryCode): string {
  return COUNTRY_COMPILED_SKILL_PROMPTS[normalizeSkillCountryCode(countryCode)];
}

export function getSkillPromptBlocks(countryCode?: CountryCode): SkillPromptBlocks {
  const code = normalizeSkillCountryCode(countryCode);
  return {
    countryCode: code,
    basePrompt: VITALLITE_BASE_SKILL_PROMPT,
    countryGuidelinePrompt: COUNTRY_GUIDELINE_SKILLS[code].body,
    fullPrompt: COUNTRY_COMPILED_SKILL_PROMPTS[code],
  };
}

/** 默认（中国）完整编译系统前缀，保持向后兼容 */
export const VITALLITE_COMPILED_SKILL_PROMPT: string = COUNTRY_COMPILED_SKILL_PROMPTS.CN;
