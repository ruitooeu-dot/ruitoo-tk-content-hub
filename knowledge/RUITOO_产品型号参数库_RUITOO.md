# RUITOO 产品型号参数库（GitHub/流水线可调用）

> 来源：RUITOO 官网 ruitoo-escooter.com / ruitoosports.com / ruitoo.com.au 页面快照（2026-12-09 抓取）。
> 用途：让 GitHub 流水线与运营层知道"我们有哪些车、每款什么定位、什么可说、什么禁说"。
> ⚠️ **双层规则**：参数是**内部知识**，用于判断/对标/选品；**对外引流内容一律不喊数值**（合规门禁会自动 BLOCK）。

---

## 一、型号总表（内部掌握）

| 型号 | 官方定位 | 电机/电压 | 续航(标称) | 轮胎 |  brake | 防水 | 净重 | 载重 | 适用内容场景 |
|---|---|---|---|---|---|---|---|---|---|
| **T2 Master** | 性能越野双电机旗舰 | 2400W 峰值双电机 / 52V 20.8Ah | 65 km | 10" 全地形 | 140mm 碟刹+液压 | IPX4 | 34 kg | 120 kg | S3 山路 / S4 滑板公园，封闭场地 |
| **M5 Pro** | 通勤生活主力 | 1200W 后驱 / 20Ah | 70 km（澳洲站口径） | 前11" 后10" 真空胎 | 双碟刹 | IPX4 | — | 120 kg | S1 城市 / S2 通勤，生活背景 |
| **RT6** | 家庭双座 / 长续航 | 800W（部分页面标 1000W 峰值）/ 48V 15.6Ah | 55 km | 10" 越野胎 | 140mm 碟刹+液压 | IPX4(IP65电池) | 24.3 kg | 120 kg | S5 家庭场景 |
| M4 Max / T2 Max | 补充款 | 官网未见完整页，待补 | — | — | — | — | — | — | 带货期后备，暂不入库 |

> ⚠️ 官网自身口径不一：RT6 在 ruitoo-escooter.com 写 800W/48V15.6Ah，ruitoosports.com 写 1000W 峰值/48V18.2Ah。对外不用具体数字，内部引用需注明来源站。

---

## 二、外观锚点（提示词锁定用，不复述）

| 型号 | 外观锚点（首帧锁死） |
|---|---|
| T2 Master | matte dark-grey frame, bright orange fork + orange rim pinstripe, vertical white text "Ruitoo T2 Master" on stem, rainbow horizontal lettering, orange-black pedal stripes, black short seat, dual round LED headlight, hexagonal orange display, 10-inch off-road tires |
| M5 Pro | commuter model, light color scheme（⚠️ `首帧_实车_去白底.jpg` 实为 M5 Pro，勿当 T2 Master 用） |
| RT6 | family two-seat model, step-through frame |

---

## 三、合规话术映射（参数 → 可说人话）

| 内部参数 | ❌ 对外禁说 | ✅ 对外可说（英文） |
|---|---|---|
| 2400W / 1200W / 800W / 峰值功率 | power, watt, 2400W, 1600W | smooth ride, city ready, responsive, effortless glide |
| 65 km/h / 52 km/h / 50 km/h / 43 mph / top speed | 任何速度数值、fastest、top speed | smooth, steady, relaxed pace |
| 65 km / 70 km / 55 km range | 具体续航里程数 | go further, fewer charging stops（过渡期可用，引流期不用） |
| road/street legal | road legal, street legal, 可上路 | ❌ 整句禁用，不写 |
| 双电机/翘头/越野 | 公共道路翘头、超速、无头盔 | closed venue/skate park only, helmet on |
| 价格/优惠码/挂车 | price, $, sale, discount code, yellow basket | 引流期一律不提 |

---

## 四、给流水线的调用约定

1. **脚本阶段**：`--product` 传型号名，程序读取外观锚点 + 场景白名单；参数表只用于内部自检，不输出到英文字幕。
2. **提示词阶段**：产品外观锚点只在首帧锁死，后续 Shot 不复述外观（防改车）。
3. **合规门禁**：英文脚本/字幕/标题中若出现 W / km/h / mph / road legal / price / $ / fastest → `[BLOCK]`。
4. **猎取阶段**：找"介绍类"爆款时，按本表型号定位匹配对标对象——性能车对标 T2 Master，通勤车对标 M5 Pro，家庭车对标 RT6；只学结构/钩子，不抄参数。

---

## 五、知识来源与时效

- 抓取时间：2026-12-09；来源为品牌公开官网页面，非第三方转述。
- 参数会随官网更新，季度复核一次；本表作为"内部常识库"，不用于对外发布具体数值。
