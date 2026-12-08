/**
 * VitalLite (轻衡健康) 专属应用级 AI Skill 入口
 * 统一从 src/ai/skills/*.SKILL.md（引入自 GitHub）与 src/ai/rules/*.md 静态编译生成，
 * 保证全应用所有 AI 调用复用同一字节不变前缀，实现高缓存命中率与低输出 Token。
 */
import {
  APP_BUNDLED_RULES,
  APP_BUNDLED_SKILLS,
  VITALLITE_COMPILED_SKILL_PROMPT,
} from '../ai/skillRegistry';

export const VITALLITE_AI_SKILL_VERSION = 'vitallite-skill-v6';
export const VITALLITE_EXPERT_SKILL_PROMPT = VITALLITE_COMPILED_SKILL_PROMPT;
export { APP_BUNDLED_SKILLS, APP_BUNDLED_RULES };
