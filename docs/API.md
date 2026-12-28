# Railway Map V2 API

JSON 请求使用 `Content-Type: application/json`，路径中的站名等文本按 URL 编码，时间戳使用 Unix 毫秒，距离单位为公里（轨道 GeoJSON 的 `length` 除外，单位为方块）。下文响应默认 HTTP 200，另有说明时以各接口为准。

失败通常返回对应 HTTP 状态和 `error.code`、`error.message`，例如 `{"error":{"code":"unauthorized","message":"未登录"}}`。字段校验可能另带 `field`、`fields` 或 `conflicts`。接口示例中的 Cookie、OAuth 授权码和令牌均为占位值。

## 无需认证

浏览器跨域预检可以向目标路径发送 `OPTIONS`。例如 `OPTIONS /api/v1/config`，附 `Origin: https://railway.example` 和 `Access-Control-Request-Method: GET`。返回 HTTP 204 空响应。配置 `server.publicBaseUrl` 后，响应同时包含 CORS 允许来源、方法、请求头和凭据设置。

### `GET /health`

服务存活探针。

- 请求无参数。示例 `GET /health`。
- 返回 `status` 为 `ok`。示例 `{"status":"ok"}`。

### `GET /api/v1/config`

获取页面启动参数和后端已选定的各世界底图。

- 请求无参数。示例 `GET /api/v1/config`。
- 返回界面配置（世界、货币、主题、地图样式、路线图、图标、默认单价、查询等待时间和实时路径）、`worldTiles`（世界名到生效底图的映射）和测试登录开关。配置测试玩家时可能带 `testAuthUUIDs`。

```json
{
  "realtimeWsPath": "/api/v1/realtime",
  "defaultWorld": "world1",
  "currencyName": "帕元",
  "themeColor": "#ffd400",
  "mapStyle": {
    "lineWidth": 3,
    "highlightWidth": 7,
    "dimOpacity": 0.2,
    "lineOpacity": 0.9,
    "stationRadius": 6,
    "stationStrokeWidth": 2,
    "stationTextSize": 12,
    "stationEnTextSize": 10,
    "stationMergePixelDistance": 28,
    "trainIconSize": 0.6
  },
  "routeDiagram": {
    "projectionThresholdBlocks": 25,
    "minStationGapPx": 32,
    "maxStationGapPx": 60,
    "trainIconScale": 0.8,
    "trackWidthPx": 7,
    "expressMinHeightPx": 240,
    "expressGradientBlendRatio": 0.06
  },
  "trainIcons": {
    "express": "/icons/express.png",
    "normal": "/icons/normal.png"
  },
  "defaultSystemLogo": "/icons/system.png",
  "defaultPricePerKm": 0.2,
  "routeSearchTimeoutMs": 10000,
  "worldTiles": {
    "world1": {
      "zoom": 14
    }
  },
  "testAuthEnabled": false
}
```

`mapStyle` 中的线宽、点大小、字大小和距离为像素，透明度为比率，列车图标大小为缩放比。底图条目可含 `tileUrl`（支持 `{z}/{x}/{y}`）、`tileSize`、`zoom`、`opacity`、`minZoom`、`maxZoom`、`minNativeZoom`、`maxNativeZoom`、`scheme`（`xyz`
或 `tms`）、`mapScale`、`mapOffset`、`center`。偏移与中心为游戏坐标 `[x,z]`。

### `GET /api/v1/meta`

获取地图版本、插件连通状态和服务器时间。

- 请求无参数。示例 `GET /api/v1/meta`。
- 返回 `geoVersion`（地图快照版本）、`online`（插件已连接）和 `serverTime`（Unix 毫秒）。示例 `{"geoVersion":"f3c210","online":true,"serverTime":1760000000000}`。

### `GET /api/v1/geojson`

获取轨道、车站和道岔的地图快照。

- 无路径或查询参数。可传 `If-None-Match`，值使用此前返回的 `ETag`。示例 `GET /api/v1/geojson`，请求头 `If-None-Match: f3c210`。
- 返回 GeoJSON `FeatureCollection`，并带 `ETag` 和 `X-Geo-Version`。匹配版本时返回 304 空响应，尚无快照时返回 404 `no-geo`。
- `Point` 坐标为 `[x,z]`，`properties.type` 为 `station` 或 `switch`，可含站名和线路归属。轨道 `LineString` 的属性包含端点、世界、线路、颜色和方块长度，可另有铁路系统、层级及 `track`（`main` 或 `siding`）。

```json
{
  "type": "FeatureCollection",
  "features": [
    {
      "type": "Feature",
      "geometry": {
        "type": "Point",
        "coordinates": [
          100,
          240
        ]
      },
      "properties": {
        "id": "a",
        "type": "station",
        "world": "world1",
        "name": "中央站",
        "lineIds": [
          "L1"
        ]
      }
    },
    {
      "type": "Feature",
      "geometry": {
        "type": "LineString",
        "coordinates": [
          [
            100,
            240
          ],
          [
            200,
            240
          ]
        ]
      },
      "properties": {
        "id": "a-b",
        "from": "a",
        "to": "b",
        "lineId": "L1",
        "world": "world1",
        "color": "#2980B9",
        "length": 100
      }
    }
  ]
}
```

### `GET /api/v1/lines`

获取公开线路快照。

- 请求无参数。示例 `GET /api/v1/lines`。
- 返回线路对象数组。对象包含 ID、名称、颜色、所属系统、有序站名、环线标记，可带折返站和仅展示标记。尚无快照时返回 `[]`
  。示例 `[{"id":"L1","name":"一号线","color":"#2980B9","systemId":"metro","stations":["中央站","东站"],"ring":false,"reverseStations":[],"displayOnly":false}]`。

### `GET /api/v1/systems`

获取公开铁路系统快照。

- 请求无参数。示例 `GET /api/v1/systems`。
- 返回系统对象数组，包含 ID、名称、每公里单价、网页 Logo 地址。尚无快照时返回 `[]`。示例 `[{"id":"metro","name":"市域铁路","pricePerKm":0.2,"logoUrl":null}]`。

### `GET /api/v1/stations`

获取公开车站别名和可换乘站组。

- 请求无参数。示例 `GET /api/v1/stations`。
- `aliases` 为中文站名到英文别名的映射，`groups` 为组名到站名数组的映射。示例 `{"aliases":{"中央站":"Central"},"groups":{"中心枢纽":["中央站","中央南站"]}}`。尚无快照时两项均为空对象。

### `GET /api/v1/trains`

获取当前列车快照。

- 请求无参数。示例 `GET /api/v1/trains`。
- 返回列车对象数组，空快照为 `[]`。对象结构与 [实时 WebSocket 的列车对象](#实时列车对象)相同。下面是普通车示例。

```json
[
  {
    "trainId": "t1",
    "world": "world1",
    "head": {
      "x": 100,
      "y": 64,
      "z": 240,
      "yaw": 90
    },
    "speedKph": 45,
    "secondsLived": 20.5,
    "trainName": "local-1",
    "cartCount": 3,
    "passengers": [
      {
        "uuid": "12345678-1234-4321-abcd-123456789abc",
        "name": "Steve"
      }
    ],
    "express": false,
    "lineId": "L1",
    "lineName": "一号线"
  }
]
```

### `GET /api/v1/players/{uuid}/avatar`

按 Minecraft Java 玩家 UUID 生成正面头像，将皮肤头盔外层按透明度叠加到脸部。

- 路径参数 `uuid` 必填，支持标准带连字符 UUID 或 32 位十六进制形式。示例 `curl -o avatar.png https://railway.example/api/v1/players/1234567812344321abcd123456789abc/avatar`。
- 返回 8×8 PNG 二进制。成功示例见下方。无效 UUID 返回 400 `bad-uuid`，找不到档案或皮肤返回 404 `no-skin`，Mojang 临时不可用时返回 502 `skin-upstream-error`。网页用本地占位头像处理这些情况。

```http
HTTP/1.1 200 OK
Content-Type: image/png
Cache-Control: public, max-age=3600

[PNG 二进制]
```

### `GET /api/v1/tiles/{source}/{world}/{z}/{x}/{y}`

读取指定地图来源的瓦片。

- `source` 为配置的外部来源 ID，`world` 为世界名，`z`、`x`、`y` 为整数瓦片坐标，均为必填路径参数。示例 `GET /api/v1/tiles/main/world1/4/12/8`。
- 返回图片二进制和对应的 `Content-Type`，浏览器缓存时间由服务器配置决定。坐标无法解析返回 400，瓦片不存在返回 404，上游不可用返回 502。

```http
HTTP/1.1 200 OK
Content-Type: image/png
Cache-Control: public, max-age=300

[瓦片图片二进制]
```

### `GET /api/v1/realtime`

升级为网页实时列车 WebSocket。连接后接收快照、更新、移除和心跳。

- 无业务参数，使用标准 WebSocket Upgrade 请求头。示例 `new WebSocket("wss://railway.example/api/v1/realtime")`。
- 成功握手返回 HTTP 101。服务端发送 JSON 文本帧，每帧包含字符串 `type` 和整数 `ts`。`ts` 是服务端生成该帧的 Unix 毫秒时间戳。

| `type` | `data` | 发送时机与处理方式 |
| --- | --- | --- |
| `snapshot` | 列车对象数组，可以为 `[]` | 连接建立时发送当前缓存中的全部列车。 |
| `update` | 非空列车对象数组 | 后端收到插件的有效列车遥测后广播。按 `trainId` 新增或替换整条列车记录，本次更新未出现的列车继续保留。 |
| `remove` | 非空列车 ID 字符串数组 | 插件通知移除或后端清理超时列车时广播。按 ID 删除列车记录。 |
| `ping` | 省略 | 服务端每 30 秒发送应用层心跳。客户端可以忽略，无需发送 JSON `pong`。 |

#### 实时列车对象

`snapshot.data`、`update.data` 和 `GET /api/v1/trains` 使用相同的列车对象结构。插件通过 `realtime.trains` 的 `data.trains` 上报这些对象，后端保留插件附加的字段，并统一 `passengers` 的格式。

| 字段 | 类型 | 含义及出现条件 |
| --- | --- | --- |
| `trainId` | 字符串 | 列车 ID，用于更新和移除。 |
| `world` | 字符串 | 游戏世界名称。 |
| `head` | 对象 | `x`、`y`、`z` 为车头游戏坐标，`yaw` 为朝向角度，四项均为数值。 |
| `speedKph` | 数值 | 当前速度，单位为千米每小时。 |
| `cartCount` | 整数 | 编组中的矿车数量。 |
| `passengers` | 对象数组 | 每项包含字符串 `uuid` 和 `name`。空车为 `[]`。后端将旧插件的姓名字符串转换为 `{"uuid":"","name":"Steve"}` 形式，列表缺失或为 `null` 时输出 `[]`。 |
| `express` | 布尔值 | `true` 表示快速车，`false` 表示普通车。 |
| `secondsLived` | 数值 | 列车运行时长，单位为秒，可含小数。当前插件随每列车上报。 |
| `trainName` | 字符串 | TrainCarts 中的列车名称。当前插件随每列车上报。 |
| `lineId` | 字符串 | 列车所属线路的 ID，插件取得非空 ID 时提供。 |
| `lineName` | 字符串 | 线路名称，插件找到对应的线路配置时提供。 |
| `destination` | 字符串 | 终点站名，快速车有路径信息时提供。 |
| `routeNodeIds` | 字符串数组 | 快速车有路径信息时提供，按行驶顺序排列。 |
| `routeLineIds` | 字符串数组 | 快速车有逐段线路信息时提供。第 `i` 项是从 `routeNodeIds[i]` 到 `routeNodeIds[i + 1]` 的线路 ID。 |

#### WebSocket 消息示例

普通车和快速车均使用 `snapshot` 和 `update`，同一个 `data` 数组可以同时包含两种车。客户端按每个列车对象的 `express` 字段区分车种。

##### 空快照

```json
{
  "type": "snapshot",
  "ts": 1760000000000,
  "data": []
}
```

##### 普通车&快速车更新

```json
{
  "type": "update",
  "ts": 1760000000250,
  "data": [
    {
      "trainId": "train2",
      "world": "world1",
      "head": {
        "x": 120,
        "y": 64,
        "z": 240,
        "yaw": 90
      },
      "speedKph": 40,
      "secondsLived": 15.5,
      "trainName": "T1",
      "cartCount": 3,
      "express": false,
      "passengers": [
        {
          "uuid": "abcdefab-1234-4321-abcd-123456789abc",
          "name": "Alex"
        }
      ],
      "lineId": "L1",   # 发车的bcspawn的归属线路id，转线会改变该值
      "lineName": "一号线"
    },
    {
      "trainId": "train2",
      "world": "world1",
      "head": {
        "x": 100,
        "y": 64,
        "z": 240,
        "yaw": 90
      },
      "speedKph": 45,
      "secondsLived": 20.5,
      "trainName": "T2",
      "cartCount": 3,
      "express": true,
      "passengers": [
        {
          "uuid": "12345678-1234-4321-abcd-123456789abc",
          "name": "Steve"
        }
      ],
      "lineId": "L1",    # 发车的bcspawn的归属线路id，不变
      "lineName": "一号线",
      "destination": "终点站",
      "routeNodeIds": ["a", "b", "c"],   # 列车经过的所有节点（bcswitcher、platform节点）
      "routeLineIds": ["L1", "L2"]    # 与 routeNodeIds 相邻对一一对应的线路id
    }
  ]
}
```

##### 列车移除

```json
{
  "type": "remove",
  "ts": 1760000030000,
  "data": [
    "train1",
    "train2"
  ]
}
```

##### 应用层心跳

```json
{
  "type": "ping",
  "ts": 1760000030000
}
```

### `GET /api/v1/auth/login`

发起 Microsoft OAuth 登录。

- 请求无参数。示例 `GET /api/v1/auth/login`。
- 返回 302，写入用于回调校验的 HttpOnly `bcts_oauth_state` Cookie。OAuth 未配置时返回 503 `auth-disabled`。

```http
HTTP/1.1 302 Found
Location: https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize?client_id=example&response_type=code&state=example-state
Set-Cookie: bcts_oauth_state=example-state; Path=/; HttpOnly; SameSite=Lax
```

### `GET /api/v1/auth/callback`

处理 Microsoft 授权回调，校验授权状态和游戏内绑定资格，签发玩家会话。

- 查询参数 `code` 为授权码，`state` 为与 `bcts_oauth_state` Cookie 匹配的值，均为必填。示例 `GET /api/v1/auth/callback?code=example-code&state=example-state`，附 `Cookie: bcts_oauth_state=example-state`。
- 返回 302 至前端首页，成功时设置 `bcts_session`。失败跳转到 `/?login=error&reason=bad-state` 等地址，其他原因含 `no-code`、`not-bound`、`login-failed`、`session-failed`。OAuth 未配置时返回 503。

```http
HTTP/1.1 302 Found
Location: https://railway.example/?login=success
Set-Cookie: bcts_session=example-session; Path=/; HttpOnly
```

### `POST /api/v1/auth/test-login`

为已列入测试名单的 UUID 签发测试会话，仅在启用测试登录时可用。

- JSON 参数 `uuid` 为必填字符串，须与测试名单条目一致。示例 `POST /api/v1/auth/test-login`，请求体 `{"uuid":"12345678-1234-4321-abcd-123456789abc"}`。
- 设置 `bcts_session` Cookie 并返回玩家身份。示例 `{"uuid":"12345678-1234-4321-abcd-123456789abc","name":"Test-12345678"}`。未启用返回 404，UUID 未获允许返回 403。

### `POST /api/v1/auth/logout`

清除浏览器的玩家会话 Cookie，允许重复调用。

- 请求无参数，可带现有会话 Cookie。示例 `POST /api/v1/auth/logout`。
- 返回 `{"ok":true}`。认证服务已配置时会同时返回使 `bcts_session` 过期的 `Set-Cookie`。

## 需要认证

### 玩家会话

以下玩家及管理接口要求有效的 `Cookie: bcts_session=example-session`。示例省略该头。没有有效会话返回 401，缺少所需的全局权限返回 403。

### `GET /api/v1/auth/me`

获取当前登录玩家。

- 请求无参数。示例 `GET /api/v1/auth/me`。
- 返回玩家 UUID 和名字。示例 `{"uuid":"12345678-1234-4321-abcd-123456789abc","name":"Steve"}`。

### `POST /api/v1/route/query`

计算快速车直达或一次换乘的联程票方案。按玩家限频，同一玩家的新请求可替代旧请求。

- JSON 参数 `startStation` 和 `endStation` 为必填站名。示例 `POST /api/v1/route/query`，请求体 `{"startStation":"中央站","endStation":"东站"}`。
- 返回候选路径数组。每项包含站名、节点和逐段线路、总距离、按线路分段及预计票价。可选 `stationSteps` 携带各站的出发线路，`departDirectionSequence` 为出发方向序列，`fareDetails` 按系统提供距离、单价和金额。联程票项的 `kind` 为 `through`，`journey`
  包含有序直达段 `legs`、`transferStations`、`totalDistance`、`totalFare` 及可选 `fareDetails`。
- 旧请求被替代时返回 409 `superseded`，限频返回 429，无地图快照返回 503，路线计算超时返回 504。

```json
[
  {
    "stations": [
      "中央站",
      "东站"
    ],
    "stationSteps": [
      {
        "stationName": "中央站",
        "departLineId": "L1"
      },
      {
        "stationName": "东站"
      }
    ],
    "nodeIds": [
      "a",
      "b"
    ],
    "lineIdSequence": [
      "L1"
    ],
    "distance": 2,
    "segments": [
      {
        "lineId": "L1",
        "distance": 2,
        "systemId": "metro"
      }
    ],
    "fareDetails": [
      {
        "systemId": "metro",
        "systemName": "市域铁路",
        "distance": 2,
        "price": 0.4,
        "rate": 0.2
      }
    ],
    "estimatedFare": 0.4,
    "kind": "direct",
    "expressRoute": true
  }
]
```

### `POST /api/v1/purchase`

为当前玩家购买一段直达票。联程各段分别请求。

- `nodeIds` 为至少两个有序路线节点 ID，`lineIdSequence` 为逐段线路 ID。可选 `speedKph` 指定最高速度，`maxUses` 指定使用次数，`throughContinuation` 标记同次联程购买的后续段。
- 请求示例 `POST /api/v1/purchase`，请求体 `{"nodeIds":["a","b"],"lineIdSequence":["L1"],"maxUses":1}`。
- 返回 `success`、`price`、`balanceAfter`，可带 `requestId`、`ticketName` 或失败原因 `reason`。出票失败可随 HTTP 200 返回，例如 `{"success":false,"reason":"rate-limited","price":0,"balanceAfter":0}`。节点不足返回 400，插件离线返回 503。

```json
{
  "requestId": "req-1",
  "success": true,
  "ticketName": "中央站 → 东站",
  "price": 0.4,
  "balanceAfter": 19.6
}
```

### `GET /api/v1/me/history`

分页获取当前玩家的乘车历史。

- 可选查询整数 `page`（默认 1）和 `pageSize`（默认 10，上限 50）。示例 `GET /api/v1/me/history?page=1&pageSize=10`。
- 返回分页对象 `items`、`page`、`pageSize`、`total`、`totalPages`。每条记录包含列车身份和类型、时间、距离、起终点和节点 ID，可能附票价、经过线路、逐段线路和结算时的坐标快照。 `geometry` 包含世界、有序折线、起终点，每条折线有线路 ID、颜色和 `[x,z]` 坐标数组。

```json
{
  "items": [
    {
      "id": 1,
      "trainId": "t1",
      "trainType": "express",
      "express": true,
      "startedAt": 1760000000000,
      "endedAt": 1760000100000,
      "distance": 2,
      "startStation": "中央站",
      "endStation": "东站",
      "paidFare": 0.4,
      "nodeIds": [
        "a",
        "b"
      ],
      "lineIds": [
        "L1"
      ],
      "segmentLineIds": [
        "L1"
      ]
    }
  ],
  "page": 1,
  "pageSize": 10,
  "total": 1,
  "totalPages": 1
}
```

### `GET /api/v1/me/profile`

获取个人中心的当前玩家、权限和可管理的铁路系统。

- 请求无参数。示例 `GET /api/v1/me/profile`。
- 返回 `player`、权限键数组 `permissions`、系统摘要数组 `systems`、插件在线布尔值 `pluginOnline`。系统摘要含 ID、名称、是否创建者或成员，可带 `logoUrl`。拥有 `system.manage_all` 时也包含其他系统。

```json
{
  "player": {
    "uuid": "12345678-1234-4321-abcd-123456789abc",
    "name": "Steve"
  },
  "permissions": [
    "station.alias"
  ],
  "systems": [
    {
      "id": "metro",
      "name": "市域铁路",
      "isCreator": true,
      "isMember": true
    }
  ],
  "pluginOnline": true
}
```

### `GET /api/v1/me/overview`

获取个人乘车、购票和交通卡统计，以及本人创建或加入的系统统计。

- 请求无参数。示例 `GET /api/v1/me/overview`。
- 返回 `player`、`stats`、线路 ID 到显示名的 `lineNames` 和 `systems`。各统计字段见示例。热门线路与站点使用 `{key,count}`，日统计使用 `{day,value}`。有记录时个人统计还可包含 `firstRideAt` 和 `longestRide`（起终点、距离和结束时间）。

```json
{
  "player": {
    "uuid": "12345678-1234-4321-abcd-123456789abc",
    "name": "Steve"
  },
  "stats": {
    "rideCount": 1,
    "totalKm": 2,
    "totalFare": 0.4,
    "ticketCount": 1,
    "ticketSpent": 0.4,
    "webTicketCount": 1,
    "cardChargeCount": 0,
    "cardChargeAmount": 0,
    "cardRideCount": 0,
    "cardRideSpent": 0,
    "visitedStations": 2,
    "favoriteLines": [
      {
        "key": "L1",
        "count": 1
      }
    ],
    "topStations": [
      {
        "key": "东站",
        "count": 1
      }
    ],
    "dailyRides": [
      {
        "day": 1760000000000,
        "value": 1
      }
    ]
  },
  "lineNames": {
    "L1": "一号线"
  },
  "systems": [
    {
      "id": "metro",
      "name": "市域铁路",
      "isCreator": true,
      "income": 0.4,
      "withdrawn": 0,
      "lineCount": 1,
      "stationCount": 2,
      "trackKm": 2,
      "dailyRevenue": [
        {
          "day": 1760000000000,
          "value": 0.4
        }
      ],
      "dailyRiders": [
        {
          "day": 1760000000000,
          "value": 1
        }
      ]
    }
  ]
}
```

### `GET /api/v1/me/players`

按玩家名或 UUID 搜索已知玩家，供成员编辑和授权界面使用。

- 可选查询参数 `q`，空值返回空数组，最多返回 20 项。示例 `GET /api/v1/me/players?q=Steve`。
- 返回 UUID 和名字组成的玩家数组。示例 `[{"uuid":"12345678-1234-4321-abcd-123456789abc","name":"Steve"}]`。

### 铁路系统、线路和车站写操作

以下通过插件保存的写操作成功时返回 `ok` 和 `warnings`。没有提示时 `warnings` 可以为 `null`。插件离线返回 503 `plugin-offline`，超时返回 504 `plugin-timeout`，插件拒绝时返回 422 并可能带 `field` 或 `conflicts`。读取使用后端保存的快照。

### `GET /api/v1/me/systems/{id}`

查看铁路系统详情。允许该系统成员、创建者和拥有 `system.manage_all` 的玩家查看。

- 路径参数 `id` 是系统 ID。示例 `GET /api/v1/me/systems/metro`。
- 返回系统配置、成员和显示名、收入与已提现额、线路数、当前玩家权限。 `pricePerKm` 为 `null` 表示使用插件默认价，`effectivePricePerKm` 为快照中的生效单价。已配置的 Logo 可通过 `logoUrl` 和 `mcLogoUrl` 返回。系统不可见或不存在时返回 404。

```json
{
  "id": "metro",
  "name": "市域铁路",
  "pricePerKm": null,
  "creator": "12345678-1234-4321-abcd-123456789abc",
  "members": [],
  "income": 0.4,
  "withdrawn": 0,
  "creatorName": "Steve",
  "memberNames": {
    "12345678-1234-4321-abcd-123456789abc": "Steve"
  },
  "lineCount": 1,
  "effectivePricePerKm": 0.2,
  "canEdit": true,
  "canDelete": true,
  "canEditMembers": true
}
```

### `PUT /api/v1/me/systems/{id}`

更新现有铁路系统。成员可编辑名称和单价，新增或移除成员需要创建者或 `system.manage_all`。

- 路径参数 `id` 是系统 ID。JSON `name` 为非空名称，`pricePerKm` 为非负数字，省略或 `null` 恢复默认价。可选 `members` 为成员 UUID 数组，省略时保留现有成员，空数组清除可移除的成员。
- 请求示例 `PUT /api/v1/me/systems/metro`，请求体 `{"name":"市域铁路","pricePerKm":0.2}`。
- 返回保存状态与插件提示。示例 `{"ok":true,"warnings":null}`。

### `DELETE /api/v1/me/systems/{id}`

删除铁路系统及其全部线路。需要创建者或 `system.manage_all`。

- 路径参数 `id` 是系统 ID，无请求体。示例 `DELETE /api/v1/me/systems/metro`。
- 返回执行状态与插件提示。示例 `{"ok":true,"warnings":null}`。

### `PUT /api/v1/me/systems/{id}/logo/{kind}`

设置系统的网页或游戏内 Logo。权限与编辑系统相同。

- `id` 是系统 ID，`kind` 是 `web` 或 `mc`。以 `multipart/form-data` 上传 `file`，支持 PNG、JPEG、WebP、GIF，最大 3 MiB。
- 请求示例 `curl -b 'bcts_session=example-session' -X PUT -F 'file=@logo.png' https://railway.example/api/v1/me/systems/metro/logo/web`。
- 返回执行状态与插件提示。示例 `{"ok":true,"warnings":null}`。

### `DELETE /api/v1/me/systems/{id}/logo/{kind}`

清除系统指定类型的 Logo，恢复默认图标。权限与编辑系统相同。

- `id` 是系统 ID，`kind` 是 `web` 或 `mc`，无请求体。示例 `DELETE /api/v1/me/systems/metro/logo/web`。
- 返回执行状态与插件提示。示例 `{"ok":true,"warnings":null}`。

### `GET /api/v1/me/systems/{id}/lines`

获取系统下完整的线路配置，按线路 ID 排序。权限与查看系统相同。

- 路径参数 `id` 是系统 ID。示例 `GET /api/v1/me/systems/metro/lines`。
- 返回线路配置数组，包含名称、颜色、所属系统、站序和仅展示标记。可选字段包含 BossBar
  颜色、到站提示和进出站通知。示例 `[{"id":"L1","systemId":"metro","name":"一号线","color":"#2980B9","bossbarStations":["中央站","东站"],"bossbarColor":"BLUE","displayOnly":false}]`。

### `PUT /api/v1/me/lines/{lineId}`

更新现有线路的完整配置。变更所属系统时还需要目标系统的编辑权限。

- 路径参数 `lineId` 是线路 ID。JSON 必填 `systemId`、`name`、`color`（`#RRGGBB`）、非空 `bossbarStations`。站序支持站名后缀 `:RV` 表示折返，末项可写 `目标线路ID:进入站`。
- 可选 `bossbarArrivalNotice`、`noticeArrival`、`noticeDeparture` 为提示配置，`bossbarColor` 支持 `PINK`、`BLUE`、`RED`、`GREEN`、`YELLOW`、`PURPLE`、`WHITE`，`displayOnly` 是布尔值。
- 请求示例 `PUT /api/v1/me/lines/L1`，请求体 `{"systemId":"metro","name":"一号线","color":"#2980B9","bossbarStations":["中央站","东站"],"bossbarColor":"BLUE","displayOnly":false}`。
- 返回执行状态与插件提示。示例 `{"ok":true,"warnings":null}`。

### `DELETE /api/v1/me/lines/{lineId}`

删除线路。需要线路所属系统的编辑权限或 `system.manage_all`。

- 路径参数 `lineId` 是线路 ID，无请求体。示例 `DELETE /api/v1/me/lines/L1`。
- 返回执行状态与插件提示。示例 `{"ok":true,"warnings":null}`。

### `GET /api/v1/me/station-aliases`

获取配置管理用的车站别名和全部站名。需要 `station.alias`。

- 请求无参数。示例 `GET /api/v1/me/station-aliases`。
- 返回 `aliases` 名称映射和 `stations` 站名数组。示例 `{"aliases":{"中央站":"Central"},"stations":["中央站","东站"]}`。

### `PUT /api/v1/me/station-aliases/{station}`

添加或修改车站英文别名。需要 `station.alias`。

- `station` 为必填路径站名，JSON `englishName` 为必填非空名称。连续空白会收拢为单个空格。
- 请求示例 `PUT /api/v1/me/station-aliases/%E4%B8%AD%E5%A4%AE%E7%AB%99`，请求体 `{"englishName":"Central Station"}`。
- 返回执行状态与插件提示。示例 `{"ok":true,"warnings":null}`。

### `DELETE /api/v1/me/station-aliases/{station}`

移除车站英文别名。需要 `station.alias`。

- `station` 为必填路径站名，无请求体。示例 `DELETE /api/v1/me/station-aliases/%E4%B8%AD%E5%A4%AE%E7%AB%99`。
- 返回执行状态与插件提示。示例 `{"ok":true,"warnings":null}`。车站无别名时返回 404。

### `GET /api/v1/me/station-groups`

获取配置管理用的车站组和全部站名。需要 `station.group`。

- 请求无参数。示例 `GET /api/v1/me/station-groups`。
- 返回组名到站名列表的映射 `groups` 和全部站名数组 `stations`。示例 `{"groups":{"hub":["中央站","中央南站"]},"stations":["中央站","中央南站","东站"]}`。

### `PUT /api/v1/me/station-groups/{group}`

新建或完整覆盖一个车站组。需要 `station.group`。

- `group` 是非空组名，不能含空格或制表符。JSON `stations` 至少包含两个不同车站。每个车站只能加入一个组。
- 请求示例 `PUT /api/v1/me/station-groups/hub`，请求体 `{"stations":["中央站","中央南站"]}`。
- 返回执行状态与插件提示。示例 `{"ok":true,"warnings":null}`。组冲突返回 422，示例 `{"error":{"code":"conflict","message":"部分车站已属于其它车站组，一个车站只能属于一个组"},"field":"stations","conflicts":{"中央站":"old-hub"}}`。

### `DELETE /api/v1/me/station-groups/{group}`

删除车站组。需要 `station.group`。

- `group` 是必填路径组名，无请求体。示例 `DELETE /api/v1/me/station-groups/hub`。
- 返回执行状态与插件提示。示例 `{"ok":true,"warnings":null}`。组不存在时返回 404。

### `GET /api/v1/admin/rbac`

查看权限点、角色、角色授权和初始超级管理员信息。需要 `admin.rbac`。

- 请求无参数。示例 `GET /api/v1/admin/rbac`。
- 返回 `permissions` 权限点、`roles` 角色、`users` 用户授权，以及 `superAdminUuid`、`superRoleId`。

```json
{
  "permissions": [
    {
      "key": "admin.audit",
      "name": "操作日志",
      "description": "查看管理操作日志"
    }
  ],
  "roles": [
    {
      "id": 2,
      "name": "审计员",
      "description": "读取操作日志",
      "builtin": false,
      "createdAt": 1760000000000,
      "permissions": [
        "admin.audit"
      ],
      "userCount": 1
    }
  ],
  "users": [
    {
      "uuid": "12345678-1234-4321-abcd-123456789abc",
      "name": "Steve",
      "roleId": 2,
      "roleName": "审计员",
      "grantedBy": "abcdefab-1234-4321-abcd-123456789abc",
      "grantedAt": 1760000000000
    }
  ],
  "superAdminUuid": "abcdefab-1234-4321-abcd-123456789abc",
  "superRoleId": 1
}
```

### `POST /api/v1/admin/rbac/roles`

新建角色。需要 `admin.rbac`。

- JSON `name` 为角色名，不能为空、最多 32 字符且不可使用 `super_admin`。 `description` 为描述，`permissions` 为权限键数组，可为空。
- 请求示例 `POST /api/v1/admin/rbac/roles`，请求体 `{"name":"审计员","description":"读取操作日志","permissions":["admin.audit"]}`。
- 返回 `ok` 和新角色数字 ID。示例 `{"ok":true,"id":2}`。

### `PUT /api/v1/admin/rbac/roles/{roleId}`

更新非内置角色。需要 `admin.rbac`。

- `roleId` 为正整数路径参数。JSON 包含 `name`、`description` 和完整 `permissions` 数组，格式与新建接口相同。
- 请求示例 `PUT /api/v1/admin/rbac/roles/2`，请求体 `{"name":"值班审计员","description":"读取操作日志","permissions":["admin.audit"]}`。
- 返回执行状态。示例 `{"ok":true}`。

### `DELETE /api/v1/admin/rbac/roles/{roleId}`

删除非内置角色。需要 `admin.rbac`。

- `roleId` 为正整数路径参数，无请求体。示例 `DELETE /api/v1/admin/rbac/roles/2`。
- 返回执行状态。示例 `{"ok":true}`。

### `POST /api/v1/admin/rbac/users`

向玩家授予角色。需要 `admin.rbac`。

- JSON `uuid` 为玩家 UUID，`roleId` 为角色数字 ID，均为必填。示例 `POST /api/v1/admin/rbac/users`，请求体 `{"uuid":"12345678-1234-4321-abcd-123456789abc","roleId":2}`。
- 返回执行状态。示例 `{"ok":true}`。

### `DELETE /api/v1/admin/rbac/users/{uuid}/roles/{roleId}`

撤销玩家的一个角色，需要 `admin.rbac`。初始超级管理员的超级角色受保护。

- 路径参数 `uuid` 为玩家 UUID，`roleId` 为正整数角色 ID，无请求体。示例 `DELETE /api/v1/admin/rbac/users/12345678-1234-4321-abcd-123456789abc/roles/2`。
- 返回执行状态。示例 `{"ok":true}`。

### `GET /api/v1/admin/settings`

查看服务器配置、代码默认值和各配置段的最后修改信息。需要 `admin.settings`。

- 请求无参数。示例 `GET /api/v1/admin/settings`。
- 返回生效的 `frontend`、`route`、`plugin`、`realtime`、`tiles`，`defaults` 包含这五段的默认值，`*Meta` 包含可选的 `updatedBy` 和 `updatedAt`。

以下成功响应节选展示各顶层字段。段内配置结构详见 [配置段更新](#put-apiv1adminsettingssection)。

```json
{
  "frontend": {
    "defaultWorld": "world1",
    "themeColor": "#ffd400",
    "currencyName": "帕元"
  },
  "route": {
    "queryRateLimitPerSecond": 3,
    "computeTimeoutMs": 15000
  },
  "plugin": {
    "heartbeatSeconds": 15,
    "purchaseTimeoutSeconds": 10,
    "purchaseMinIntervalSeconds": 3,
    "configTimeoutSeconds": 10
  },
  "realtime": {
    "trainTimeoutSeconds": 30,
    "clientSendBuffer": 64
  },
  "tiles": {
    "worlds": {
      "world1": [
        {
          "static": {
            "zoom": 14
          }
        }
      ]
    },
    "sources": []
  },
  "defaults": {
    "frontend": {
      "defaultWorld": "world1",
      "themeColor": "#ffd400",
      "currencyName": "帕元"
    },
    "route": {
      "queryRateLimitPerSecond": 3,
      "computeTimeoutMs": 15000
    },
    "plugin": {
      "heartbeatSeconds": 15,
      "purchaseTimeoutSeconds": 10,
      "purchaseMinIntervalSeconds": 3,
      "configTimeoutSeconds": 10
    },
    "realtime": {
      "trainTimeoutSeconds": 30,
      "clientSendBuffer": 64
    },
    "tiles": {
      "worlds": {
        "world1": [
          {
            "static": {
              "zoom": 14
            }
          }
        ]
      },
      "sources": []
    }
  },
  "frontendMeta": {
    "updatedBy": "12345678-1234-4321-abcd-123456789abc",
    "updatedAt": 1760000000000
  },
  "routeMeta": {},
  "pluginMeta": {},
  "realtimeMeta": {},
  "tilesMeta": {}
}
```

### `GET /api/v1/admin/settings/tiles/status`

查看外部地图发现及世界匹配状态。需要 `admin.settings`。

- 请求无参数。示例 `GET /api/v1/admin/settings/tiles/status`。
- 返回 `sources` 数组、缓存条目数 `cacheItems` 和缓存字节数 `cacheBytes`。来源项包含 ID、类型、配置 URL、世界列表，以及可选的 `error` 和 `discoveredAt`。世界项的 `name` 是世界名，可另有匹配地图 `map`、跳过原因 `skip` 或底图参数 `tile`。

```json
{
  "sources": [
    {
      "id": "main",
      "type": "dynmap",
      "url": "https://map.example/dynmap/",
      "discoveredAt": 1760000000000,
      "worlds": [
        {
          "name": "world1",
          "map": "flat",
          "tile": {
            "zoom": 14,
            "opacity": 1
          }
        }
      ]
    }
  ],
  "cacheItems": 120,
  "cacheBytes": 1048576
}
```

### `PUT /api/v1/admin/settings/{section}`

完整替换一个可编辑配置段。需要 `admin.settings`。

- 路径参数 `section` 取下表中的值。JSON 请求体直接放该段字段。省略字段会按该段默认规则处理，保存前可读取当前设置并带回需要保留的值。
- 例如 `PUT /api/v1/admin/settings/realtime`，请求体 `{"trainTimeoutSeconds":30,"clientSendBuffer":64}`。
- 成功返回更新后的所有设置、默认值和元信息，格式与 [配置读取及响应示例](#get-apiv1adminsettings) 相同。验证失败时 HTTP 400，例如 `{"error":{"code":"invalid","message":"配置校验失败"},"fields":[{"field":"trainTimeoutSeconds","message":"不能为负数"}]}`
  。未知段返回 404。

| `section`  | 请求体字段                                                                                                                                                                                                                                           |
|------------|-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `frontend` | 与公开配置中的 `realtimeWsPath`、`defaultWorld`、`currencyName`、`themeColor`、`mapStyle`、`routeDiagram`、`trainIcons`、`defaultSystemLogo`、`defaultPricePerKm`、`routeSearchTimeoutMs` 相同。                                                                   |
| `route`    | `queryRateLimitPerSecond` 为查询限频，`computeTimeoutMs` 为计算超时。 `maxDistanceResults`、`maxPriceResults`、`minDirectResults`、`maxTransferResults` 控制候选数量。 `searchWeightDistance`、`searchWeightPrice`、`transferMinImprovement` 为 0 至 1 的比率。               |
| `plugin`   | `heartbeatSeconds`、`purchaseTimeoutSeconds`、`purchaseMinIntervalSeconds`、`configTimeoutSeconds` 分别为心跳间隔、购票超时、购票间隔和配置写入超时，单位均为秒。                                                                                                                 |
| `realtime` | `trainTimeoutSeconds` 是列车状态有效秒数，`clientSendBuffer` 是每个新建前端 WebSocket 的发送缓冲帧数。                                                                                                                                                                   |
| `tiles`    | `worlds` 将世界映射到按优先级排列的底图，`sources` 为外部地图来源。可设置 `cacheMaxMb`、`cacheTtlSeconds`、`synthCacheTtlSeconds`、`blankCacheTtlSeconds`、`browserCacheSeconds`、`discoveryRefreshSeconds`、`upstreamTimeoutSeconds`、`upstreamConcurrency`、`renderJpegQuality`。 |

`tiles.sources` 条目含 `id`、`type`（目前为 `dynmap`）、`url` 和可选 `map`。每个底图条目包含 `static` 或 `external` 之一。 `static` 使用公开配置的底图字段。 `external` 指定 `source`
，可加 `zoom`、`opacity`、`minZoom`、`maxZoom`、`center`、`synthZoomLevels`、`synthMarginBlocks`。

### `POST /api/v1/admin/settings/{section}/reset`

恢复指定配置段的默认值。需要 `admin.settings`。

- 路径参数 `section` 与配置更新接口相同，无请求体。示例 `POST /api/v1/admin/settings/realtime/reset`。
- 成功返回重置后的所有设置、默认值和元信息，格式与 [配置读取及响应示例](#get-apiv1adminsettings) 相同，例如重置后的 `realtime` 为 `{"trainTimeoutSeconds":30,"clientSendBuffer":64}`。未知段返回 404。

### `GET /api/v1/admin/audit`

分页筛选管理操作日志。需要 `admin.audit`。

- 可选查询参数 `actor`（UUID 精确匹配或玩家名模糊匹配）、`action`（操作前缀）、`from` 和 `to`（包含边界的 Unix 毫秒）、`page`（默认 1）及 `pageSize`（默认 20，超过 100 时恢复默认值）。
- 请求示例 `GET /api/v1/admin/audit?actor=Steve&action=system.&from=1760000000000&page=1&pageSize=20`。
- 返回 `items`、`page`、`pageSize`、`total`、`totalPages`。每项包含操作者、动作、目标、成功标记和时间，可含作为字符串编码的 JSON `detail` 及失败原因 `reason`。

```json
{
  "items": [
    {
      "id": 1,
      "actorUuid": "12345678-1234-4321-abcd-123456789abc",
      "actorName": "Steve",
      "action": "system.update",
      "target": "metro",
      "detail": "{}",
      "success": true,
      "createdAt": 1760000000000
    }
  ],
  "page": 1,
  "pageSize": 20,
  "total": 1,
  "totalPages": 1
}
```

### 插件令牌

### `GET /internal/plugin`

插件连接后端的双向 WebSocket。新连接会替换已有插件连接。

- 无查询参数，使用标准 WebSocket Upgrade 并附 `Authorization: Bearer <shared-token>`。令牌与后端 `plugin.sharedToken` 和插件 `web-link.shared-token` 一致。示例连接地址 `wss://railway.example/internal/plugin`，请求头 `Authorization: Bearer example-token`。
- 成功返回 `HTTP/1.1 101 Switching Protocols`，令牌缺失或错误时返回 401 和纯文本 `unauthorized`。
- JSON 帧包含 `type`、`ts`、可选关联 ID `id` 和随消息类型变化的 `data`。插件先发送 `hello`，后端回送关联的 `welcome`，随后发送 `sync.request`。

请求帧示例

```json
{
  "type": "hello",
  "id": "handshake-1",
  "ts": 1760000000000,
  "data": {
    "serverId": "survival",
    "pluginVersion": "2.1.0",
    "worlds": [
      "world1"
    ]
  }
}
```

响应帧示例

```json
{
  "type": "welcome",
  "id": "handshake-1",
  "ts": 1760000000001,
  "data": {
    "serverTime": 1760000000001,
    "acceptedVersion": "2.1.0"
  }
}
```

| 方向      | 类型                                                                                            | `data` 结构                                                                                            |
|---------|-----------------------------------------------------------------------------------------------|------------------------------------------------------------------------------------------------------|
| 插件 → 后端 | `snapshot.geo`                                                                                | `{featureCollection}`，值为公开 GeoJSON 结构。                                                               |
| 插件 → 后端 | `snapshot.lines` / `snapshot.systems` / `snapshot.lines.private` / `snapshot.systems.private` | `{lines: [...]}` 或 `{systems: [...]}`，对应公开或私有快照。                                                     |
| 插件 → 后端 | `snapshot.stations`                                                                           | `{aliases,groups}`，与公开车站接口结构一致。                                                                      |
| 插件 → 后端 | `realtime.trains` / `realtime.removed`                                                        | 分别为 `{trains:[...]}` 和 `{trainId}`，移除也接受 `{trainIds:[...]}`。                                         |
| 插件 → 后端 | `ride.event` / `ride.payment`                                                                 | 站点事件包含 `trainId`、`nodeId`、`trainType`、`arrivedAt` 和 `passengers` 等。付款事件包含 `trainId`、`player`、路线与票价等。 |
| 插件 → 后端 | `revenue.event`                                                                               | `{eventId,type,player,amount,time}`，可附 `detail` 和按系统分配的 `allocations`。                               |
| 插件 → 后端 | `auth.bind` / `auth.unbind`                                                                   | 玩家身份 `{uuid,name}`，消息类型决定绑定或解绑。                                                                      |
| 插件 → 后端 | `purchase.result` / `config.result`                                                           | 以 `requestId` 关联请求的结果，含 `success` 和可选失败原因，购票另含票价与余额。                                                 |
| 后端 → 插件 | `ping`                                                                                        | 应用层心跳，插件回 `pong`。                                                                                    |
| 后端 → 插件 | `sync.request`                                                                                | `{what}`，值为 `geo`、`lines`、`systems`、`stations` 或 `all`。                                              |
| 后端 → 插件 | `purchase.request`                                                                            | `{requestId,playerUuid,playerName,nodeIds,lineIdSequence}`，可附 `speedKph` 和 `maxUses`。                |
| 后端 → 插件 | `config.request`                                                                              | `{requestId,op,actorUuid,actorName,payload}`，负载随配置操作变化。                                              |
| 后端 → 插件 | `event.ack`                                                                                   | `{eventIds:[...]}`，确认乘车或营收事件已落库。                                                                     |

列车遥测示例。后端将列车对象同时用于 REST 快照和前端实时 WebSocket。旧版字符串乘客列表会转换为 UUID 为空的玩家对象。升级时先更新网页后端和前端，再更新插件。

```json
{
  "type": "realtime.trains",
  "ts": 1760000000000,
  "data": {
    "trains": [
      {
        "trainId": "t1",
        "world": "world1",
        "head": {
          "x": 100,
          "y": 64,
          "z": 240,
          "yaw": 90
        },
        "speedKph": 45,
        "cartCount": 3,
        "passengers": [
          {
            "uuid": "12345678-1234-4321-abcd-123456789abc",
            "name": "Steve"
          }
        ],
        "express": false,
        "lineId": "L1"
      }
    ]
  }
}
```
