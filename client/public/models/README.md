# 外部 3D 模型资产热插槽（.glb）

本目录用于存放 Blender 脚本导出或 AI 图生 3D（混元 3D / Tripo / Meshy 等）生成的 `.glb` 模型。
系统启动时会读取本目录的 `manifest.json`，若其中登记了某家公司的模型路径，将自动加载该 `.glb` 并居中缩放至标准地皮尺寸；未登记的自动使用内置高质感 PBR 写实建筑。

## 支持的键名
- `independent`：独立落子精品小旅馆
- `tower` / `luxor` / `american` / `worldwide` / `festival` / `continental` / `imperial`：7 家连锁公司旗舰总部主楼
- `${companyId}_branch`（可选）：该公司的分店副楼模型

## 示例 `manifest.json`
```json
{
  "imperial": "/models/imperial.glb",
  "tower": "/models/tower.glb",
  "independent": "/models/independent.glb"
}
```
