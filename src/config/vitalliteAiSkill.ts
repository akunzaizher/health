/**
 * VitalLite (轻衡健康) 专属应用级 AI Skill 入口
 * 统一从 src/ai/skills/*.SKILL.md（引入自高星 GitHub 医疗/健康项目）、
 * src/ai/skills/guidelines/{cn,us,jp,kr,gb}.SKILL.md（五国官方最新健康指南与权威医学知识）
 * 与 src/ai/rules/*.md 静态预编译生成：
 * - 第一层共享核心前缀跨国家/跨任务 100% 字节一致；
 * - 第二层按用户所选国家实时切换对应官方健康指南与医学标准，同国家跨任务 100% 字节一致，
 *   兼顾实时国家标准切换、零跨国串味、高前缀 KV 缓存命中与低输出 Token。
 */
import {
  APP_BUNDLED_RULES,
  APP_BUNDLED_SKILLS,
  COUNTRY_COMPILED_SKILL_PROMPTS,
  COUNTRY_GUIDELINE_SKILLS,
  VITALLITE_BASE_SKILL_PROMPT,
  VITALLITE_COMPILED_SKILL_PROMPT,
  compileCountrySkillPrompt,
  getCountryGuidelineSkill,
  getSkillPromptBlocks,
  normalizeSkillCountryCode,
  type BundledAiAsset,
  type CountryGuidelineSkillAsset,
  type SkillPromptBlocks,
} from '../ai/skillRegistry';

export const VITALLITE_AI_SKILL_VERSION = 'vitallite-skill-v10';
export const VITALLITE_EXPERT_SKILL_PROMPT = VITALLITE_COMPILED_SKILL_PROMPT;
export {
  APP_BUNDLED_SKILLS,
  APP_BUNDLED_RULES,
  COUNTRY_GUIDELINE_SKILLS,
  COUNTRY_COMPILED_SKILL_PROMPTS,
  VITALLITE_BASE_SKILL_PROMPT,
  compileCountrySkillPrompt,
  getCountryGuidelineSkill,
  getSkillPromptBlocks,
  normalizeSkillCountryCode,
  type BundledAiAsset,
  type CountryGuidelineSkillAsset,
  type SkillPromptBlocks,
};
