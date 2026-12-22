# NetEase-Plugin

<div align="center">

TRSS-Yunzai 网易游戏插件：通过网易大神查询游戏战绩、赛季数据、周报数据、好友数据，支持网页扫码登录。

**作者：huli**

</div>

## 安装

🔧 Yunzai 根目录执行命令安装

推荐使用 git 进行安装，以方便后续使用 `#网易更新` 升级：

```bash
git clone --depth=1 https://github.com/huliaiya/NetEase-Plugin.git ./plugins/NetEase-Plugin
```

> [!NOTE]
> 如果你的网络环境较差，无法连接到 Github，可以使用代理加速下载服务：

```bash
git clone --depth=1 https://ghproxy.521002.xyz/https://github.com/huliaiya/NetEase-Plugin.git ./plugins/NetEase-Plugin
```

🔧 安装依赖

```bash
cd ./plugins/NetEase-Plugin && pnpm install
```

重启机器人。发 `#网易帮助` 看指令。

## 指令

| 指令 | 说明 |
| --- | --- |
| `#网易登录` | 扫码登录（自动轮询 + 自动绑定角色） |
| `#网易全局登录` | 主人扫码登录全局账号（插件全局凭据用它） |
| `#网易登录状态` | 查看登录与绑定状态 |
| `#网易退出` | 退出登录，清除凭据与绑定角色 |
| `#绑定网易 <roleId> [昵称]` | 绑定游戏角色 |
| `#我的网易` | 查看绑定列表 |
| `#切换网易 <序号>` | 切换当前角色 |
| `#删除网易 <序号>` | 删除绑定 |
| `#大神主页 [uid]` | 大神主页资料卡 |
| `#蛋仔战绩` | 蛋仔赛季战绩 |
| `#蛋仔周报` | 蛋仔周报数据 |
| `#蛋仔好友` | 蛋仔好友数据 |
| `#光遇王国日记` | 光·遇我的王国日记 |
| `#网易签到` | 一键签到蛋仔 + 光遇 |
| `#蛋仔签到` | 蛋仔派对圈子签到 |
| `#光遇签到` | 光·遇圈子签到（含福利中心/天天领福利） |
| `#蛋仔充值活动` / `#光遇充值活动` / `#充值活动 <游戏>` | 充值活动页截图 |
| `#签名服务状态` | 查看签名服务运行状态 |
| `#网易设置 <字段> <值>` | 配置凭据（主人，一般扫码自动完成） |
| `#网易更新` / `#网易更新日志` | 插件更新（主人） |
| `#网易帮助` | 帮助（随机背景图） |

## 配置方式

**多用户隔离**：每个人 `#网易登录` 后，登录凭据和绑定的游戏角色都按自己的 QQ / openid 分开存。
TRSS 框架把官方机器人和 OneBot 的用户标识统一映射成 `e.user_id`，两种适配器都支持；A 扫码绑定只影响 A，不会串到 B。

两种方式改配置，效果一样：

1. **锅巴面板**（推荐）：装了 guoba-plugin-next 的话，在面板「网易游戏插件」里可视化修改所有设置，敏感字段（token/Cookie）自动打码。
2. **指令 / 手改**：`#网易设置 <字段> <值>`，或直接编辑 `config/config/config.yaml`。

`#网易登录` 登录后凭据会自动存好，一般不用手动配置。

## 帮助图

`#网易帮助` 每次渲染都会从 `https://t.alcy.cc/mp` 拉一张随机背景图，每次都不一样。
图片转成 base64 直接塞进模板，**不落盘、不缓存**，用完即弃。API 失败或图太大时自动回退默认渐变背景。

## 从 App 存储提取 token（root 手机，推荐）

扫码登录已完整跑通（见下节），一般不需要读 App 存储。只有想绕过扫码、直接复用 App 现有登录态时才用下面的方法。

**方法一：纯文件扫描（先试这个）**

```bash
adb push tools/find_token.sh /sdcard/
adb shell 'su -c "sh /sdcard/find_token.sh"'
```

脚本扫描 `shared_prefs/*.xml` 和 `databases/*`，grep 出 token/uid/deviceid 相关行。

**方法二：Frida hook（token 加密时用）**

如果文件里是密文，hook 网络层直接抓请求头里的 `gl-token`：

```bash
# 手机上运行 frida-server，然后电脑执行：
frida -U -f com.netease.godlikelite -l tools/hook_token.js --no-pause
```

打开战绩页，终端会打印 `gl-token`/`gl-uid`/`gl-deviceid`。

拿到三个值后 `#网易设置 glToken/glUid/glDeviceId` 填入即可。

## 扫码登录（网页协议，已完整跑通并实测闭环）

扫码走网易**网页协议**（`ds.163.com`），不用抓包、不用 root、不用手填 token。
发 `#网易登录` 出二维码后，机器人**每 3 秒自动轮询**，扫码确认后自动完成登录，
并**自动拉取账号下绑定的所有游戏角色**（蛋仔派对、光遇等）完成绑定，不用手动绑。

```
#网易登录         生成二维码，之后自动轮询+自动绑定角色
#网易登录状态     查看登录与绑定状态
```

完整链路（2026-12-20 实测跑通，拿到真实战绩数据）：
```
1. GET  q.reg.163.com/qrcode/getqrcodeid/?product=godlike_web      → uuid
       （返回是 `200\n{json}` 文本，不是标准 JSON）
2. GET  q.reg.163.com/qrcode/getGeneralUrlQrcode?uuid=..           → 二维码图片
3. GET  q.reg.163.com/qrcode/qrcodeauthstatus?product=..&uuid=..   → 408 等待 / 200 已确认
4. GET  q.reg.163.com/qrcode/qrcodeauth?product=..&uuid=..&newQrCode=1
       → 授权确认（关键步骤，漏这步会导致 Cookie 全空）
5. GET  q.reg.163.com/qrcode/qrcodeSetCookie?..                    → URS 登录 Cookie
6. POST inf.ds.163.com/v1/web/base/login                           → uid + ds 会话 Cookie
7. POST inf.ds.163.com/v1/web/game/report/getReportToken           → 战绩 token + dts
8. POST inf.ds.163.com/v1/web/role-list-query/getBindList           → 绑定的所有游戏角色
```

第 7 步签名算法（从网页 JS 逆出）：
```
GL-CheckSum = SHA1( JSON.stringify(body) + GL-X-XSRF-TOKEN ).hex
// body = { appKey:'u5', roleId:<uid>, server:'1', source:1, type:'weekly' }
```

实测第 7 步返回的 token 与抓包里的战绩 token 完全一致，且能直接查 a19 战绩接口拿到完整数据。
扫码成功后自动保存 `reportToken`/`dts`/`cookie`，并把第 8 步拿到的角色（appKey/roleId/区服/昵称）自动写进绑定表。

> 换 token 用的是账号 uid，查战绩用的是游戏角色 ID，两者不冲突；登录态在时角色列表一并拉全。

## 已破解的接口链路（2026-12-20 抓包实证）

战绩查询走的是网易大神极速版（`com.netease.godlikelite`），链路分两步：

**第一步：换战绩 token**（`god.gameyw.netease.com`，需要 GL 鉴权头）

```
POST /v1/app/gameData/getReportToken
Body: {"appKey":"u5","roleId":"<角色ID>","server":"1","source":1,"type":"weekly"}
请求头: gl-token / gl-uid / gl-version / gl-clienttype / gl-source / gl-deviceid / gl-nonce
响应: {"result":{"token":"...","day":"20261207"},"code":200}
```

**第二步：查战绩数据**（`a19-v3-bigdata.gameyw.netease.com`，**不需要 GL 签名头**，只需 query 带 token）

```
GET /a19-bigdata/apis/outer/u5/battle/role/detail   # 赛季角色详情
GET /a19-bigdata/apis/outer/u5/battle/friend/detail  # 好友战绩
GET /a19-bigdata/apis/outer/u5/week/report           # 周报
query: dts=<day> server=1 role_id=<ID> token=<第一步的token> game=u5 season_id=<赛季ID>
```

赛季 ID 由 `POST /v1/app/gameData/game-season-time/getByAppKey`（Body `{"appKey":"u5"}`）自动取当前赛季。

**关键结论**：
- `gl-token` 是登录态会话 token，一次登录管全局，不是每次变。
- 战绩数据接口**不需要** `gl-checksum` 签名——那是主站/签到接口的机制。所以查战绩不用逆向签名。
- 换 token 的 `getReportToken` 才需要 GL 头，但实测也没有 `gl-checksum`（只有 `playerLoginNotify`/`roleGameData` 这类写操作才有 checksum）。
- 极速版和普通版共用同一套 `gl-token`；战绩数据只有极速版入口，但数据接口同源。

这三步已内置在 `utils/api.js`，配好 `gl-token`/`gl-uid`/`gl-deviceid` 即可用。

## 抓包清单（自定义接口时用）

插件已把接口层做成模板驱动：你抓到包，把数据填进 `config/requests/*.yaml`，不用改代码。

### 1. 准备抓包环境

- 手机装网易大神 App，登录已绑定游戏角色的账号。
- 电脑/手机抓包：Charles、Fiddler、mitmproxy 或 HttpCanary（Android）任选。
- 装好 CA 证书，能解 HTTPS。

### 2. 找到战绩工具

在大神 App 里进目标游戏的圈子 → 游戏工具 → 战绩工具。例如蛋仔派对圈子里有赛季总结、周报、好友等战绩工具。分别打开你要查的页面：
- 赛季战绩页
- 周报页
- 好友页

### 3. 每个页面抓这些

对每个页面，记录一条请求的完整信息：

1. **完整 URL**（含域名、路径）
2. **方法**：GET 还是 POST
3. **全部请求头**：尤其 `token`、`Cookie`、`Content-Type`、任何 `sign`/`checksum`/`nonce`/`timestamp` 类字段
4. **query 参数**：全部键值对
5. **POST body**：原文（如果是加密串，整串复制）
6. **响应 JSON**：复制一份完整返回

### 4. 填进模板

把 `config/requests/season.example.yaml` 复制成 `season.yaml`，按抓包填：

```yaml
name: 赛季战绩
method: GET
url: 'https://抓到的域名/路径'
headers:
  token: '{token}'
  Cookie: '原样粘贴'
params:
  roleId: '{roleId}'
  # 其他 query 参数照抄
body: ''
```

- 占位符含义见 `config/requests/season.example.yaml` 顶部注释
- 不填模板就走内置真实接口，已经能用

`weekly`（周报）、`friends`（好友）同理。

### 5. 配置登录凭据

从抓包里取 `gl-token`、`gl-uid`、`gl-deviceid`，私聊主人发：

```
#网易设置 glToken <值>
#网易设置 glUid <值>
#网易设置 glDeviceId <值>
```

或直接编辑 `config/config/config.yaml`：

```yaml
dashen:
  glToken: '抓包里的 gl-token'
  glUid: '抓包里的 gl-uid'
  glDeviceId: '抓包里的 gl-deviceid'
  glVersion: '4.28.0'
gameId: 'u5'
server: '1'
```

推荐直接用 `#网易登录` 登录（自动保存 `reportToken`/`dts`，无需手填）。只有手动模式才需要填 `gl-token`。

### 6. 关于签名

查战绩的三个数据接口**不需要** `gl-checksum` 签名，配好上面三个值即可。
只有主站写操作（如 `roleGameData`、`playerLoginNotify`）才带 `gl-checksum`——那部分本插件暂时不用。如果将来要做签到，再逆向签名算法。

把抓包结果发我，我帮你把模板和签名补完整。

## 目录结构

```
NetEase-Plugin/
├── index.js              入口，手动导出 apps
├── apps/                 命令层（bind / stats / help）
├── components/           配置、路径
├── utils/                账号池、接口客户端、渲染、YAML
├── config/
│   ├── default_config/   默认配置
│   ├── config/           用户配置（运行生成）
│   └── requests/         接口模板（抓包填这里）
├── guoba.support.js      锅巴面板适配
├── resources/help/       帮助图模板
└── utils/randomBg.js     帮助图随机背景
```
