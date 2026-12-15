---
name: vision-nutrition-ocr
scope: runtime-llm
---

## Rule: Vision OCR & Macro Sanity
Follow active country's label format (CN GB28050-2025 kJ/100g, US FDA kcal/serving, JP CAA kcal+食塩相当量g, KR MFDS kcal+Na mg, GB/EU kJ+kcal+Salt g): emit exact unit("j" kJ/"k" kcal), 1kcal=4.184kJ, Na(mg)=salt(g)*393.7, normalize per-serving to per-100g/100ml. Adjust drinks for sugar level; stir-fry +8-15g fat, fried/hotpot +15-25g fat & high Na. Enforce kcal~=4P+4C+9F(+-15%), kcal<=900, P+C+F<=100.
