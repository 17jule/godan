# jvar — Java 变量名生成器

中文输入，一键输出符合 Java 规范的变量名。极简 CLI 工具，统一远程翻译（有道/iciba），零配置开箱即用。

## 安装

```bash
cd tools/java-var-gen
npm install
npm run build
npm link   # 全局注册 godan / gd 命令
```

## 基本用法

```bash
godan <中文描述>             # 默认小驼峰 + 所有风格变体
godan 用户名                  # → username
godan 缓存过期时间             # → cachePastDueTime
godan Redis缓存               # → redisCache（支持中英混合）
gd 支付状态                    # → stateOfPayment（gd 是 godan 的短别名）
```

## 命名风格

```bash
godan 用户 -s camel          # user      （默认）
godan 用户 -s pascal         # User      （类名）
godan 用户 -s upper-snake    # USER      （常量）
godan 用户 -s snake          # user
godan 用户 -s kebab          # user      （项目名）
```

## 布尔语义智能识别

自动检测「是否」「有效」「可用」等布尔语义词：

```bash
godan "是否有效"                # → isValid       (默认 is 前缀)
godan "是否有效" --bool none    # → valid         (POJO 字段，阿里规范不加 is)
godan "是否有效" --bool has     # → hasValid      (持有数据语义)
godan "是否可删除" --bool can   # → canDelete     (能否执行动作)
```

支持的复合布尔词：`是否`、`有效`、`可用`、`可见`、`成功`、`存在`、`完成`、`允许`、`已删除`、`已启用`、`为空`、`必填`、`只读`、`过期`、`通过`、`合法`、`安全`、`活跃`、`在线`、`公开`、`默认`、`临时`、`自动`、`并发` 等。

## 类型后缀

根据变量用途添加类型后缀，DTO/VO/DO/DAO 自动保留全大写：

```bash
godan 用户 --type list           # userList
godan 用户 --type map            # userMap
godan 用户 --type set            # userSet
godan 用户 --type array          # userArray
godan 用户 --type count          # userCount
godan 用户 --type time           # userTime
godan 用户 --type flag           # userFlag
godan 用户信息 --type dto -s pascal  # UserInfoDTO
godan 商品信息 --type vo             # merchandiseNewsVO
godan 用户 --type dao -s pascal      # UserDAO
godan 用户 --type do -s pascal       # UserDO
```

## JSON 输出（供脚本集成）

```bash
godan 用户名 --json
```

```json
{
  "name": "username",
  "variants": {
    "camel": "username",
    "pascal": "Username",
    "upper-snake": "USERNAME",
    "snake": "username",
    "kebab": "username"
  },
  "tokens": [...],
  "translated": [{ "word": "用户名", "english": "username", "source": "youdao" }],
  "unknown": [],
  "isBoolean": false
}
```

## 翻译架构

**无本地词典，所有翻译统一走远程 API**：

```
输入中文 → 布尔标记剥离(本地) → 分段(中文段/英文段)
                                    ↓
                          中文段 → translate()
                                    ↓
              ┌─────────────────────┼─────────────────────┐
              ↓                     ↓                     ↓
         1. 本地缓存          2. 有道词条API        3. iciba suggest
        (~/.config/)        (dict.youdao.com)    (dict-mobile.iciba.com)
              │                     │                     │
              └──── hit ────────────┘                     │
                            miss ↓                        │
                                  └──── hit ──────────────┘
                                            miss ↓
                                  4. 复合短语拆分翻译
                                  (按词汇边界拆子词→逐个翻译→拼接)
```

- **无需 API Key**：有道 jsonapi + iciba suggest 均为免费公开接口
- **结果缓存**：翻译结果持久化到 `~/.config/java-var-gen/cache.json`，重复查询毫秒级返回
- **复合短语兜底**：当整句翻译失败时，按已知词汇边界拆分子词分别翻译后拼接
- **自定义超时**：`--timeout 3000` 调整单次请求超时（默认 5000ms）

## 参考规范

- [Java 命名规范（博客园）](https://www.cnblogs.com/liqiangchn/p/12000361.html)
- [阿里巴巴 Java 开发手册命名约定]
- [afc163/fanyi 翻译实现](https://github.com/afc163/fanyi)

## 设计要点

| 特性 | 说明 |
|------|------|
| 零配置 | 安装即用，无需 API Key |
| 统一远程翻译 | 无本地词典，所有中文→英文走有道/iciba |
| 布尔 POJO 兼容 | `--bool none` 遵循阿里规范：字段不加 is 前缀 |
| 缩写保留 | DTO/VO/DO/DAO 在 camel/PascalCase 下保持全大写 |
| 多词拆分 | 「缓存过期时间」→ cache + past + due + time |
| 中英混合 | 「Redis缓存」→ redisCache |
| 翻译缓存 | 在线结果本地持久化，重复查询秒级返回 |
| 复合短语兜底 | 整句翻译失败时自动拆分子词分别翻译 |
