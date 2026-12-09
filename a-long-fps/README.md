# A 大道 · Desert Strike

纯 Three.js（r160，本地内置，无需联网）实现的第一人称射击网页游戏，地图仿 CS:GO Dust2 的 **A 大道（Long A）**。
你扮演 1 名 **CT**，使用 **M4A4**，对抗从长道大门一波波推进的 **T**（持 **AK47**），守住 A 点共 8 个回合。

## 运行

ES Module 不能直接用 `file://` 打开，需要一个静态服务器。任选其一：

- **PowerShell**：在本目录执行 `.\start-server.ps1`（自动寻找可用的 Python），然后浏览器打开 <http://127.0.0.1:8765/>
- 或 `python -m http.server 8765`
- 或 VS Code 的 Live Server 插件
- 推荐 Chrome / Edge（需要 Pointer Lock）

## 操作

| 按键 | 功能 |
|---|---|
| W A S D | 移动 |
| 鼠标 | 瞄准，左键射击（自动） |
| R | 换弹（30/90） |
| Shift | 静步（更准、更安静） |
| C / Ctrl | 下蹲（更准） |
| 空格 | 跳跃（可以跳上木箱 → 蓝色集装箱） |
| Esc | 暂停 |

## 玩法

- 回合制：第 N 回合刷出 `min(2+N, 8)` 名 T，全部消灭即回合胜利，8 回合后任务完成；阵亡则失败。
- T 会沿长道推进、发现你后停下打点射/左右横移，也会听枪声警觉；越往后回合反应越快、越准。
- 爆头一击必杀（M4 头部 132 / 身体 33 / 腿 24），T 的 AK 身体约 4 发致命。
- 左上角雷达显示你视野内或刚开过枪的 T；回合间补 30 HP、满护甲、补弹药。
- 所有纹理、音效（枪声、换弹、脚步、命中、爆头、回合提示、环境风声）均为程序化生成，无任何外部资源。

## 文件结构

```
index.html          页面与 HUD/界面
css/style.css       样式
vendor/three.module.js  Three.js r160
js/main.js          游戏循环、回合流程、射击判定、雷达 Spot
js/map.js           A 大道地图（长道、A 点高台、坑、大门、掩体）、碰撞、地面高度
js/player.js        CT 移动/跳跃/下蹲/受击/摄像机
js/weapon.js        M4A4 第一人称模型、射击、后坐力、换弹动画、弹壳
js/bots.js          T 模型（AK47）、AI（巡逻/感知/交战/卡住恢复）
js/effects.js       曳光、弹孔、火花/尘土/血液粒子、枪口闪光
js/audio.js         WebAudio 合成音效
js/hud.js           HUD、雷达、击杀信息、伤害方向、结算
js/util.js          工具
```
