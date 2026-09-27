# 电池电量估算

网页端根据电压变化与采样电流构建能量曲线，用于估算剩余电量、可用容量和健康度。本文说明当前算法及限制，不作为电池精度或寿命的保证。

实现入口为 [batteryLearn.ts](../src/stores/batteryLearn.ts)，界面通过 [useBatteryLearn.ts](../src/hooks/useBatteryLearn.ts) 查询结果，参考电压曲线定义在 [battery.ts](../src/utils/battery.ts)。

## 数据来源与单位

设备快照由 `useDeviceStore` 接收。其订阅回调在电池数据和序列号可用时调用学习逻辑，两次调用至少间隔 400 ms。设备上报容量为 0 时，调用方使用 18,000 mWh 作为默认容量。

| 字段 | 含义 | 单位 |
| --- | --- | --- |
| `voltageMv` | 当前电池电压 | mV |
| `currentMa` | 电池电流，正值表示充电 | mA |
| `capacityMwh` | 设备配置的标称容量 | mWh |
| `powSta` | 电源状态，1 表示充电中 | 无 |
| `serialNumber` | 学习数据的设备索引 | 无 |

设备直接上报的 `rcapMwh` 与网页学习算法估算的剩余容量是不同数据。解释界面数值时，应先确认所用字段。

## 电压转移记录

算法把一次电压跨度及其间估算的能量保存为转移记录：

```ts
interface TransitionEntry {
  fromMv: number;
  toMv: number;
  mwh: number;
}
```

例如，电压从 3,700 mV 降至 3,650 mV，期间累计 105.3 mWh，就得到一条跨度为 50 mV 的记录。构建曲线时，能量均分到该记录覆盖的每个 1 mV 区间。

充电记录保存在 `chargeTransitions`，放电记录保存在 `dischargeTransitions`。同一电压附近的多条放电记录可以共同参与估算，无需先获得一次完整的放电记录。

每台设备的数据还包含配置容量、充电效率、计数、学习状态、时间戳和未提交的累积段。完整结构以源码中的 `DeviceLearnData` 为准。`learnedCapacityMwh` 仍存在于存储结构，但界面返回的同名值由曲线实时计算。

## 采样处理

### 采样条件

`tick` 先执行以下检查：

1. 处于 `paused` 状态时直接返回。
2. 电流绝对值小于 10 mA 时，仅更新时间戳并把本次能量设为 0。
3. 两次采样间隔大于 60 秒时，跳过该间隔的积分，更新时间戳并把本次能量设为 0。
4. 首次采样的时间间隔为 0，因此本次积分能量也为 0；后续状态处理仍会执行。

有效采样使用当前电压与电流估算这段时间的能量：

```text
deltaMwh = voltageMv × abs(currentMa) × dtSec / 3_600_000
```

这相当于用当前采样值近似整个采样间隔。负载变化、长间隔和测量噪声都会影响结果。

### 转移提交

算法通过 `pendingFromMv` 和 `pendingMwh` 暂存未提交的跨度与能量：

- 尚无起点时，记录当前电压和本次能量。
- 电压不变时，继续累计能量。
- 电压变化且方向未反转时，提交一条转移记录，再更新起点。
- 电压方向反转时，丢弃旧累积段，以当前采样重新开始。

充放电状态变化优先于电压方向判断。若状态切换时电压也变化，旧累积能量提交到旧状态的列表，本次能量归入新状态；若电压未变，则丢弃无法形成跨度的旧累积段。

## 满充条件与充电效率

通过采样条件检查后，满足以下条件会进入满充分支：

```text
isCharging && voltageMv >= 4100 && abs(currentMa) < 500
```

由于小于 10 mA 的样本已提前返回，实际进入该分支的电流绝对值至少为 10 mA。

该分支使用放电曲线最高点和充电记录总量更新效率：

```text
rawEfficiency = dischargeCurveMax / totalChargeMwh
newEfficiency = clamp(oldEfficiency × 0.75 + rawEfficiency × 0.25, 0.5, 1)
```

只有充电总量和放电曲线最高点均大于 0 时才更新效率。初始效率为 0.92。

随后清空充电记录、重置未提交段，并把 `cycleCount` 加 1。放电记录保留。当前实现没有满充状态的边沿检测，因此连续满足条件的采样可能重复增加计数，不能将其直接解释为独立充放电循环次数。

充电效率的保存与更新不等于它已经参与所有电量计算；当前放电曲线查询主要使用放电记录和配置容量。

## 累积曲线与电量

`buildCumulativeCurve` 按以下方式构建曲线：

1. 将每条记录的能量均分到 `[min(fromMv, toMv), max(fromMv, toMv))` 区间。
2. 对覆盖同一 1 mV 区间的值取算术平均。
3. 在 `SOC_TABLE` 的电压范围内累加能量。缺少采样的区间使用项目中的 VTC6 参考曲线斜率，并按配置容量缩放。

这里的重叠记录使用算术平均，不是指数移动平均。没有转移记录时，函数直接生成参考曲线。

曲线点包含 `voltageMv`、`remainingMwh` 和 `fromData`。`remainingMwh` 表示从最低参考电压累加到该电压的估算可用能量；`fromData` 表示该点是否使用采样数据。

```text
学习容量 = 曲线最高点的 remainingMwh
剩余容量 = 不高于当前电压的最后一个曲线点的 remainingMwh
电量百分比 = 剩余容量 / 学习容量 × 100
健康度 = 学习容量 / 配置容量 × 100
```

`useBatteryLearn()` 对界面返回值进行取整。缺少序列号或设备学习数据时，容量、电量和健康度等值为 `null`。设备记录已存在但没有放电样本时，仍可能根据参考曲线返回结果，此时 `hasData` 为 `false`，可信度为 0。

健康度是模型估算比值，不能直接作为实测电池健康结论。

## 覆盖率与可信度

界面覆盖率以百分比表示：先将放电记录的最高、最低电压跨度除以 1,200 mV，再乘以 100 并取整。对应公式为：

```text
coveragePct = round((maxMv - minMv) / 1200 × 100)
```

这与 Hook 中的 `Math.round((maxMv - minMv) / 12)` 等价。该指标不统计跨度内部的空白区间，Hook 也没有将结果限制到 100%。

可信度在 store 中单独计算，先把覆盖率限制到 1，再按下式评分：

```text
coverage = min(1, (maxMv - minMv) / 1200)
baseScore = 12 + round(coverage × 43)
cycleBonus = min(cycleCount, 4) × 8
densityBonus = min(12, round(transitionsLength / 5))
freshness = 最近采样距今不足 60 天时取 1，否则取 0.6
credibility = min(100, round((baseScore + cycleBonus + densityBonus) × coverage × freshness))
```

没有放电记录时返回 0。该分数是数据量、跨度和新鲜度的启发式指标，不是统计学置信度或误差百分比。

## 断连与后台限制

电压曲线允许重连后继续估算，不要求维护从满充开始的连续剩余量。不过，断连期间的能量并不会自动恢复。

网页隐藏时会停止轮询。超过 60 秒的采样间隔不参与积分，但当前实现只更新时间戳，并未在该分支清空旧的 `pendingFromMv` 和 `pendingMwh`。因此不能把它描述为“每次重连都从当前电压重新开始”。

电压跳变也不一定对应真实能量变化。把跨度均分可以生成曲线，但不能消除负载变化、电压回弹和测量误差。

## 保存、导入与重置

学习数据由 Zustand `persist` 中间件保存，键名为 `w96p-battery-learn-v2`，按设备序列号分组。应用层不另行手写 `localStorage` 读写。

- 配置容量变化时，`ensureDevice` 重建该设备的学习数据。
- 导出包含该设备的完整数据对象，包括未提交段。
- 普通导入替换当前设备的数据。
- 合并导入追加放电记录，取较大的计数，并平均两份充电效率；不会自动去重。
- `_version` 为 2 的数据会补齐缺失字段；其他版本重建为初始数据。
- 重置会删除指定设备的学习记录。

验证算法时，可参考 [batteryLearn.test.ts](../src/stores/batteryLearn.test.ts)。测试只能验证所覆盖的逻辑，真实容量误差仍需通过设备测量评估。
