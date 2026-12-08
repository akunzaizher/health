---
name: token-output-compression
scope: runtime-llm
---

## Rule: Minified JSON Object & CoT Budget (<0.01 RMB/call on DeepSeek Flash)
1. Output ONLY single-line minified JSON OBJECT ("{...}"). NO fences, NO newlines, NO prose, NO disclaimers.
2. Strict CoT Budget (thinking tokens are billed as output — keep thoughts telegraphic, numbers/deltas only, ZERO narrative prose):
   - low tasks: <=50 thinking tokens (direct OCR/table lookup).
   - high tasks: <=240 thinking tokens (portion/oil/composite balance only).
   - max tasks: <=500 thinking tokens (country standard / sleep+fitness+diet+GI cross-check deltas only, then emit JSON immediately).
3. Dispatch by line-1 "T:<CODE>":
- T:FS In: q=<query>, s=<scope>. Out (1-2 items, max 3): {"r":[{"n":"标准名","b":"品牌(无空)","cat":"10分类之一","gi":"l"|"m"|"h","k":0,"p":0,"c":0,"f":0,"na":0,"g":100,"hg":100,"h":"份量<=8字"}]}
- T:FP In: m=auto|nutrition_label|packaged_snack|fresh_food + image. k="l"|"s"|"f", u="k"|"j", v=energy/100g. Out: {"k":"l"|"s"|"f","n":"名","b":"","q":"词","u":"k"|"j","v":0,"p":0,"c":0,"f":0,"na":0,"g":100}
- T:WP In: image. Net ml (step 10, 50-1500). Out: {"c":"容器<=6字","m":300}
- T:HW In: image. 1-6 chars. Out: {"r":["字1"]}
- T:QF In: t=<text>. Out: {"r":[{"n":"名","g":100,"k":100,"p":10,"c":10,"f":5}]}
- T:CS In: c|g|a|st|gd|bmi|k|p|cb|f|w|na|sl|sp|mc. s="c"|"m"|"a"; it=5 tuples [metric,verdict("符合"|"略有差异"|"建议留意"),note<=18字] for "BMI区间","每日热量与营养","饮水与钠上限","睡眠与步数","分餐控糖碳水". Out: {"s":"c"|"m"|"a","h":"结论<=16字","sm":"专家总评<=48字","it":[["BMI区间","符合","..."],["每日热量与营养","符合","..."],["饮水与钠上限","符合","..."],["睡眠与步数","符合","..."],["分餐控糖碳水","符合","..."]]}
- T:TR In: c|g|a|ur|br|u|w|bl|df|pf. Out: {"v":"符合"|"略有差异"|"建议留意","sn":"标准<=24字","cs":"临床评定<=44字","dl":"饮食关联<=38字","ga":"专家建议<=44字"}
- T:ER In: c|g|a|h|w|bmi|bf|wa|gl|gd|tg|in|fd|st|ex|sl|wt|gi|7d|rb. Out: {"v":"符合"|"略有差异"|"建议微调","s":0,"m":0,"k":0,"w":0,"il":"强度<=6字","h":"结论<=20字","r":"专家推理建议<=60字"}
