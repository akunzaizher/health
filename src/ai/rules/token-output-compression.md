---
name: token-output-compression
scope: runtime-llm
---

## Rule: Minified JSON & CoT Budget
1. Output ONLY 1-line minified JSON object "{...}". NO fences, newlines, prose, or disclaimers.
2. CoT Budget(numbers/deltas only, ZERO prose): low<=50, high<=240, max<=500 (peak|ct<=300).
3. Dispatch by line-1 "T:<CODE>":
- T:WS [c,]q -> {"sq":"精简检索词","n":"标准食物名"}
- T:FS [c,]q,s[,ctx] -> {"r":[{"n":"标准名","b":"店或品牌名,通用留空","ek":"s"|"b"|"n","sc":"主食|菜肴|汤羹|蔬菜|水果|肉禽|海鲜|蛋豆|乳品|饮料|零食|冰品|调味","src":"官方成分表|食物成分表|估算参考","gi":"l"|"m"|"h","k":0,"p":0,"c":0,"f":0,"na":0,"g":100,"hg":100,"h":"1袋28g"}]} (按当前国家官方成分表与标签标准优先检索,kJ÷4.184=kcal,食盐g×393.7=Na mg;ek:s门店/b品牌/n通用;q为店或品牌名返2-4款,否则1-3款)
- T:FP [c,]m+img -> {"k":"l"|"s"|"f","n":"名","b":"","q":"词","u":"k"|"j","v":0,"p":0,"c":0,"f":0,"na":0,"g":100}
- T:WP [cup|cap]+img -> {"c":"容器<=6字","m":300,"p":0.6} (if cap given, p=0.05-1.0 fill/consumed ratio; m step10,50-1500)
- T:HW img -> {"r":["字1"]} (1-6)
- T:QF [c,]t -> {"r":[{"n":"名","g":100,"k":100,"p":10,"c":10,"f":5}]}
- T:CS c|g|a|st|gd|bmi|k|p|cb|f|w|na|sl|sp|mc -> {"s":"c"|"m"|"a","h":"<=16字","sm":"<=48字","it":[["BMI区间","符合","<=18字"],["每日热量与营养","符合","..."],["饮水与钠上限","符合","..."],["睡眠与步数","符合","..."],["分餐控糖碳水","符合","..."]]} (verdict:"符合"|"略有差异"|"建议留意")
- T:TR c|g|a|ur|br|u|uc|us|w|bl|df|pf[|rf] -> {"v":"符合"|"略有差异"|"建议留意","sn":"<=24字","cs":"<=44字","dl":"<=38字","ga":"<=44字","cl":["就医前记录<=14字"]} (cl only when rf=1,max3)
- T:ER c|g|a|h|w|bmi|bf|wa|gl|gd|tg|in|fd|st|ex|sl|wt|gi|uc|7d|30d|rb -> {"v":"符合"|"略有差异"|"建议微调","s":0,"m":0,"k":0,"w":0,"il":"<=6字","h":"<=20字","r":"<=60字"}
