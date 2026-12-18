---
description: "HarnBill project model workflow rule: Neon for planning/spec/test cases, Hydrogen for execution."
---

# HarnBill Model Workflow Rule (Neon → Hydrogen)

1. **Planning, Spec Design & Test Cases:** ใช้โมเดล **Gemini 4 Neon** (`gemini-4-neon-*`) ในการวางแผน ออกแบบ Spec และเขียน Test Cases
2. **Implementation / Execution:** เมื่อวางแผนและออกแบบเสร็จแล้ว ให้ใช้โมเดล **Gemini 4 Hydrogen** (`gemini-4-hydrogen-medium`) ในการลงมือทำงานและเขียนโค้ด (รวมถึง worker ใน `/swarm`)
