# 反直觉研究所

> 三个用错直觉就想不通的知识点 —— 每一个都配了一台**能上手操作**的模型。

统一首页(星图门厅)+ 三个独立的交互式动画站点,全部是**单文件、零依赖**的静态网页。

---

## 目录结构

```
fuzzy-fortnight/                    ← 本仓库根目录(部署后即为网站根)
├── index.html                      ← 统一首页「反直觉研究所」
├── README.md
├── test/
│   └── smoke.js                    ← 首页自检(需 Node,零第三方依赖)
├── twos-complement/index.html      ← ① 补码游乐场
├── grandfather-paradox/index.html  ← ② 祖父悖论 · 时间线实验室
└── stoicism/index.html             ← ③ 斯多葛主义 · 柱廊下的操作手册
```

> ✅ 上面三个子目录**已就位**(每个都含 `index.html` 与 `README.md`)。
> 本地双击 `index.html` 就能直接点进三个站 —— 本地结构与部署后的线上结构完全一致。

## 三个作品

| # | 站点 | 知识点 | 规模 | 核心交互 |
|---|------|--------|------|----------|
| 01 | 补码游乐场 | 计算机如何表示负数 | 9 节 / 5 分钟 | Canvas 数字钟表、位翻转动画、4/8/16 位转换器、溢出绕圈、减法即加法 |
| 02 | 祖父悖论 · 时间线实验室 | 时间的自指矛盾 | 10 节 / 6 分钟 | 拖拽「你」回到 1945 年扣动扳机、因果链逐节熄灭、自洽性原则击杀实验、时间线分叉 |
| 03 | 斯多葛主义 · 柱廊下的操作手册 | 控制二分法 · 判断与情绪 | 10 节 / 7 分钟 | 可控/不可控分类器、情绪仪表、德性天平、消极想象、俯瞰视角 |

## 本地查看

**直接双击 `fuzzy-fortnight\index.html`** 即可,三颗星和「进入」按钮都能正常跳转
(本地目录结构 = 线上结构:`twos-complement/`、`grandfather-paradox/`、`stoicism/`)。

想看更接近线上的效果,也可以在 `fuzzy-fortnight` 目录里起一个本地服务:

```powershell
cd E:\AI_Assistant_Hub\DSH\fuzzy-fortnight
python -m http.server 8000      # 然后浏览器打开 http://localhost:8000
```

> ⚠️ **维护提醒**:三个站现在各有**两份**副本 —— 原始目录
> (`DSH\twos-complement-playground\`、`DSH\grandfather-paradox\`、`DSH\stoicism\`)
> 和合集子目录(`DSH\fuzzy-fortnight\...`)。
> 以后要改内容,**请改合集子目录里的那份**(那才是会上传的),否则本地与线上会不一致。

## 第一步:目录已就位(附重建方法)

三个子目录已经就位,每个都含 `index.html` 与 `README.md`:

```
twos-complement/          grandfather-paradox/          stoicism/
```

如果以后需要重建(比如换机器),有三种办法:

**A. 复制命令**(目录名最整齐)

```powershell
$src = "E:\AI_Assistant_Hub\DSH"; $dst = "$src\fuzzy-fortnight"
New-Item -ItemType Directory -Force "$dst\twos-complement","$dst\grandfather-paradox","$dst\stoicism" | Out-Null
Copy-Item "$src\twos-complement-playground\index.html" "$dst\twos-complement\index.html"       -Force
Copy-Item "$src\grandfather-paradox\index.html"        "$dst\grandfather-paradox\index.html" -Force
Copy-Item "$src\stoicism\index.html"                   "$dst\stoicism\index.html"            -Force
```

**B. 资源管理器**:手动新建三个同名文件夹,把各站的 `index.html` 复制进去。

**C. 文件夹改名**:把 `twos-complement-playground` 重命名为 `twos-complement`,
上传时直接拖这三个文件夹(不需要复制)。

## 第二步:部署到 GitHub Pages

1. 浏览器登录 GitHub,打开仓库 **https://github.com/devil52-pt/fuzzy-fortnight**
2. 点 **Add file → Upload files**
3. 在资源管理器打开 `E:\AI_Assistant_Hub\DSH\fuzzy-fortnight`,把里面的
   `index.html`、`README.md`、`test`、`twos-complement`、`grandfather-paradox`、`stoicism`
   **一起拖进上传区域**(GitHub 会保留文件夹层级)
4. 点 **Commit changes**
5. 仓库页 **Settings → 左侧 Pages**
   - Source:**Deploy from a branch**
   - Branch:**`main`** / **`/ (root)`** → **Save**
6. 等 1~3 分钟,访问:

   **https://devil52-pt.github.io/fuzzy-fortnight/**

   → 三个站分别位于 `/twos-complement/`、`/grandfather-paradox/`、`/stoicism/`

> 网页拖拽上传有个已知限制:**不能上传空文件夹**。所以请确保三个子目录里已经有 `index.html` 再拖。

## 自检脚本

`test/smoke.js` 内置最小 DOM 桩与 Canvas 2D 桩,不需要安装任何依赖:

```powershell
node test\smoke.js
```

它校验首页的:内联脚本语法、星野初始化(165 个星点)、三颗星体与链接路径、
连线高亮交互、第二屏三张作品卡与「进入」链接、后台暂停逻辑等。

## 设计说明

- **视觉方向:星图档案** —— 三个知识点是三颗星(青 / 紫 / 金,分别对应三个站的主色),标题渐变也由这三色构成
- **动效强度:中等** —— 星野视差 + 星体点亮 + 悬停浮出信息卡;不做粒子爆炸、鼠标拖尾、音效
- **移动端** —— 视差整体关闭,星图改为三张可点卡片(无悬停依赖)
- **无障碍** —— 星体是原生 `<a>`,可 Tab 聚焦、Enter 进入;`prefers-reduced-motion` 下全部动效降级为静态星图
