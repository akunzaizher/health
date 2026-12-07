import clinicalNutritionSkillRaw from './skills/clinical-nutrition.SKILL.md?raw';
import nutritionAnalyzerSkillRaw from './skills/nutrition-analyzer.SKILL.md?raw';
import promptCachingSkillRaw from './skills/prompt-caching-strategy.SKILL.md?raw';

import clinicalSafetyRuleRaw from './rules/clinical-safety-and-standards.md?raw';
import tokenCompressionRuleRaw from './rules/token-output-compression.md?raw';
import promptCachingInvariantsRuleRaw from './rules/prompt-caching-invariants.md?raw';

export interface BundledAiAsset {
  id: string;
  kind: 'skill' | 'rule';
  source: string;
  body: string;
}

function stripYamlFrontmatter(md: string): string {
  return md.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n*/, '').trim();
}

/**
 * 固定顺序编译所有内置 GitHub Skills 与应用 Rules（顺序永不漂移、无任何动态变量），
 * 确保 DeepSeek / OpenAI / Anthropic / Gemini 前缀 KV Cache 100% 字节一致。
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
    id: 'prompt-caching-strategy',
    kind: 'skill',
    source: 'https://github.com/affaan-m/ECC/blob/main/skills/prompt-caching-strategy/SKILL.md',
    body: stripYamlFrontmatter(promptCachingSkillRaw),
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

export const VITALLITE_COMPILED_SKILL_PROMPT: string = [
  '# VitalLite Health Clinical & Nutrition Expert Panel (v2)',
  'You are VitalLite Health Chief Specialist Panel (Clinical Nutritionist, Endocrinologist, Gastroenterologist, Urologist, Sports Medicine Physician). Follow all bundled Skills & Rules strictly.',
  ...APP_BUNDLED_SKILLS.map((s) => s.body),
  ...APP_BUNDLED_RULES.map((r) => r.body),
].join('\n\n');
