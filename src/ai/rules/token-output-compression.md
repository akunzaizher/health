---
name: token-output-compression
scope: runtime-llm
---

## Rule: Minified JSON & CoT Budget
1. Output ONLY 1-line minified JSON object "{...}". NO fences, newlines, prose, or disclaimers.
2. CoT Budget(numbers/deltas only, ZERO prose): low<=50, high<=240, max<=500 reasoning tokens.
3. Dispatch by line-1 "T:<CODE>":
- T:FS q,s -> {"r":[{"n":"名","b":"","cat":"10分类","gi":"l"|"m"|"h","k":0,"p":0,"c":0,"f":0,"na":0,"g":100,"hg":100,"h":"份<=8字"}]} (1-2,max3)
- T:FP m+img -> {"k":"l"|"s"|"f","n":"名","b":"","q":"词","u":"k"|"j","v":0,"p":0,"c":0,"f":0,"na":0,"g":100}
- T:WP img -> {"c":"容器<=6字","m":300} (step10,50-1500)
- T:HW img -> {"r":["字1"]} (1-6)
- T:QF t -> {"r":[{"n":"名","g":100,"k":100,"p":10,"c":10,"f":5}]}
- T:CS c|g|a|st|gd|bmi|k|p|cb|f|w|na|sl|sp|mc -> {"s":"c"|"m"|"a","h":"<=16字","sm":"<=48字","it":[["BMI区间","符合","<=18字"],["每日热量与营养","符合","..."],["饮水与钠上限","符合","..."],["睡眠与步数","符合","..."],["分餐控糖碳水","符合","..."]]} (verdict:"符合"|"略有差异"|"建议留意")
- T:TR c|g|a|ur|br|u|w|bl|df|pf -> {"v":"符合"|"略有差异"|"建议留意","sn":"<=24字","cs":"<=44字","dl":"<=38字","ga":"<=44字"}
- T:ER c|g|a|h|w|bmi|bf|wa|gl|gd|tg|in|fd|st|ex|sl|wt|gi|7d|rb -> {"v":"符合"|"略有差异"|"建议微调","s":0,"m":0,"k":0,"w":0,"il":"<=6字","h":"<=20字","r":"<=60字"}
