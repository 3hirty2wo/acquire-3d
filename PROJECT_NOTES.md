# 3D 网页版《并购风云》（Acquire）项目交接笔记

## 1. 项目目标
把经典经济桌游《并购风云》（Acquire）做成 **傍晚黄金时刻的悬空微缩城市沙盘** 联机网页游戏（无桌面、真实街道分格、偏真实玻璃幕墙酒店、行人沿街漫步并走进走出酒店），支持电脑和手机浏览器点链接和朋友开黑。

## 2. 硬件与部署架构
- **开发机**：Windows（Git 2.53、Node.js v24.19）。本地开发调试并推送到 GitHub。
- **服务器**：闲置 M1 MacBook Air（8G + 256G，无公网 IP）。拉取代码后单端口运行：
  ```bash
  git pull
  npm install
  npm run build
  npm start        # 默认监听 0.0.0.0:3000（可用 PORT=xxxx 改端口）
  ```
- **内网穿透与域名**：
  - 使用 **Sakura Frp（樱花内网穿透）** 海外节点免备案，仅需映射 1 条指向本地 `3000` 端口的隧道（后端直接托管前端静态资源 + Socket.IO）。
  - 阿里云域名完成实名认证后解析到樱花海外节点即可使用。
- **代码仓库**：`https://github.com/3hirty2wo/acquire-3d.git`（已绑定 `origin`，默认分支 `main`）。

## 3. 已完成功能与关键设计决策
- **完整规则与联机系统**（4/4 单元测试通过）：
  - 2~6 人联机房间（4 位房间号加入）、浏览器凭证断线重连、服务端权威判定、手牌仅发给本人彻底防偷看、房主可切换公开/隐藏他人现金与持股。
  - 完整实现建公司送 1 股、扩建、2~4 家连环并购（平手选收购方与结算顺序）、大/小股东分红（含平分向上取整到 `$100` 与唯一股东通吃）、股票留/2换1/卖、每回合最多买 3 股、11 格安全公司、永久死牌一键替换、终局判定与大清算。
  - **电脑人支持**：大厅房主可一键「+ 添加电脑人」，单人随时开局试玩。
- **7 家连锁公司命名、档位与品牌色**（沿用 2023 新版配色体系）：
  - 低档：大厦（Tower，黄）、豪华（Luxor，红）
  - 中档：美国（American，蓝）、世界（Worldwide，紫）、节庆（Festival，绿）
  - 高档：大陆（Continental，青蓝）、帝国（Imperial，亮橙）
- **傍晚悬空微缩城市 3D 场景**（无桌面，电脑 60 帧 / 手机自动降密保流畅）：
  - **地界与街道**：精工深岩切面悬空浮岛 + 香槟金腰线；12×9 深灰细颗粒沥青街道、十字路口斑马线、石板人行道、待开发规划地皮与低调编号、`InstancedMesh` 暖光路灯与街角行道树。
  - **写实酒店建筑群**：独立落子为街角精品小旅馆；连锁公司由 **1 座差异化超高旗舰总部主楼 + 其余地皮同品牌深色屋面细光檐副楼 + 外圈品牌微光路缘石** 组成；全部采用玻璃幕墙反光 + 傍晚错落室内暖光 + 南侧大堂迎宾雨棚；纯 3D 画布内 Sprite 公司铭牌，绝不遮挡任何弹窗或 HUD。
  - **活体街道行人系统**：3 次 `InstancedMesh` Draw Call（桌面 110 人 / 手机 48 人），沿人行道漫步过街，路过酒店门口按公司规模权重自动拐进大堂入住，并有住客陆续走出汇入街流。
  - **傍晚黄金时刻光影**：`ACESFilmicToneMapping` + 零外网依赖 `<Environment>` 傍晚柔光箱反射（IBL）+ 暖金斜阳主光 + 暮色冷蓝补光。
  - **可插拔 `.glb` 资产热插槽**：通过 `client/public/models/manifest.json` 注册即可热替换任意外部 `.glb` 模型（自动按地皮尺寸归一化居中并开阴影），方便依次对比内置 PBR / Blender 脚本 / AI 图生 3D 模型。

## 4. 核心目录索引
```text
桌游网站/
├── shared/
│   ├── constants.ts               # 7家公司配色/档位、原版股价与分红表
│   └── types.ts                   # 前后端共享状态与 Socket 事件类型
├── server/
│   ├── index.ts                   # Express + Socket.IO 单端口入口与静态托管
│   ├── roomManager.ts             # 房间管理、断线重连、防偷看同步、电脑人调度
│   ├── bot.ts                     # 电脑人 AI 决策逻辑
│   └── game/
│       ├── rules.ts               # 合法落子、死牌、连通块、分红与终局判定
│       ├── engine.ts              # 完整《并购风云》服务端状态机
│       └── engine.test.ts         # 核心规则自动化测试
└── client/
    ├── public/models/
    │   ├── manifest.json          # 外部 .glb 模型热替换清单（默认 {}）
    │   └── README.md              # 放入 Blender / AI 模型的使用说明
    └── src/
        ├── App.tsx                # 主应用入口（支持 ?preview=hq 样板间模式）
        ├── store/useGameStore.ts  # Socket.IO 状态管理与重连凭证
        ├── components/            # Lobby / Hud / HandBar / ActionModals
        └── scene/
            ├── boardLayout.ts     # 12×9 街区、街道、人行道与门厅坐标体系
            ├── materials.ts       # PBR 贴图中心（沥青/地皮/玻璃幕墙暖光/光晕）
            ├── CityDistrict.tsx   # 悬空浮岛、街道、路标与 Instanced 路灯/绿植
            ├── HotelModels.tsx    # .glb 热加载器 + 独立旅馆/副楼/7座旗舰写实建筑
            ├── HotelLot.tsx       # 地皮迎宾广场、微光路缘石、3D铭牌与落子预览
            ├── Pedestrians.tsx    # InstancedMesh 活体街道行人（走进/走出酒店）
            └── BoardScene.tsx     # 傍晚黄金时刻 IBL 光影、性能自适应与场景装配
```

## 5. 本地调试与预览方式
```bash
npm run typecheck    # TypeScript 类型检查
npm test             # 运行规则单元测试
npm run build        # 打包前端到 dist/public 与后端到 dist/server.cjs
npm start            # 启动服务（http://localhost:3000）
```
- **正常建房开黑**：`http://localhost:3000`
- **傍晚微缩城市样板间（360° 检阅 7 座旗舰+副楼+行人进出酒店）**：`http://localhost:3000/?preview=hq`

## 6. 下一步待办（下次对话可直接接着干）
1. **模型路线对比体验**（老大计划三种逐个试，目前已完成第 1 种高质感 PBR 写实建筑）：
   - 路线 B：本机装免费开源 Blender，用自动化脚本生成高精带真实倒角/镂空窗格的 7 座酒店 `.glb`，登记进 `client/public/models/manifest.json` 对比效果。
   - 路线 C：用混元 3D / Tripo 免费额度生成写实酒店 `.glb`，压缩减面后登记进 `manifest.json` 对比效果。
2. **手感与细节打磨**：按老大试玩反馈调整相机视角、手机触控排版、音效或战局细节。
3. **正式部署上线**：在 M1 MacBook Air 拉代码启动服务，配好樱花内网穿透 + 阿里云域名，喊朋友实战开黑。
