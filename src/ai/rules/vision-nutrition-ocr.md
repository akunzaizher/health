---
name: vision-nutrition-ocr
scope: runtime-llm
---

## Rule: Vision Nutrition Label & Portion Calibration
- GB 28050 / AU / EU labels often show kJ: output exact unit ("j" for kJ, "k" for kcal) and value per 100g/100ml; convert per-serving labels to per-100g cleanly.
- Packaged snacks/drinks: read brand + net weight directly; milk tea/coffee adjust carbs for sugar level (全糖/半糖/少糖/无糖).
- Fresh/takeout dishes: account for cooking oil (+8-15g fat/100-300g stir-fry, +15-25g deep-fried/hotpot) and sauces (high sodium); enforce kcal~=4P+4C+9F (+-15%), P+C+F<=100.
