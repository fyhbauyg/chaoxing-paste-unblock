# chaoxing-paste-unblock

解除**超星学习通**考试页对复制粘贴的限制（"只能录入不能粘贴"）的油猴脚本。

[![Tampermonkey](https://img.shields.io/badge/install-Tampermonkey-009688?logo=tampermonkey&logoColor=white)](https://raw.githubusercontent.com/fyhbauyg/chaoxing-paste-unblock/main/chaoxing-paste-unblock.user.js)
[![version](https://img.shields.io/badge/version-3.0-blue)](https://raw.githubusercontent.com/fyhbauyg/chaoxing-paste-unblock/main/chaoxing-paste-unblock.user.js)
[![license](https://img.shields.io/badge/license-MIT-green)](LICENSE)

## 🚀 点击安装

1. 浏览器安装 [Tampermonkey](https://microsoftedge.microsoft.com/addons/detail/tampermonkey/iikmkjmpaadaobahmlepeloendndfphd)（Edge / Chrome 通用）。
2. **点击这里 → [安装脚本](https://raw.githubusercontent.com/fyhbauyg/chaoxing-paste-unblock/main/chaoxing-paste-unblock.user.js)**，油猴会自动弹出安装页，点"安装"。
3. 刷新考试页即可粘贴。

> 脚本用 `@run-at document-start` 注入，**必须刷新页面**才生效。

## ✨ 功能

| 场景 | 说明 |
|---|---|
| 粘贴被拦 | 丢弃页面的 `paste` 监听 + window 捕获阶段安全网，**不** `preventDefault`，浏览器默认插入照常执行 |
| Ctrl+V 在 keydown 就被取消 | 捕获阶段放行 Ctrl+C/V/X；已被取消时用 `navigator.clipboard.readText()` 手动补插 |
| **UEditor 答题框在 iframe 里** | 每个 iframe realm 单独装防护：递归扫描 + MutationObserver + load 事件 + 1.5s 轮询兜底 |
| `user-select:none` 禁选中 | 每个 realm 注入 `user-select:text!important`，恢复复制 |
| `beforeinput(insertFromPaste)` 拦截 | 捕获阶段挡掉页面处理器 |
| 粘贴后延时清空反制 | 60ms/300ms 检查文本是否被清，被清则用原型版 `execCommand('insertText')` 补插（绕过页面对 execCommand 的覆写） |
| inline `onpaste="return false"` | MutationObserver 持续清理 |

## 🔍 自检

控制台输入：

```js
__dshPasteDiag
```

```
{ v: '3.0', realms: 2, frames: 1, dropped: 5, pasteAllowed: 1, repaired: 0, keyFellBack: 0 }
```

- `realms ≥ 2`：主页面 + 编辑器 iframe 都已装上
- `pasteAllowed` 增长：粘贴事件已被接管
- `repaired` 增长：页面在反制、脚本在补插
- 控制台出现绿色 `[dsh-paste] v3 已安装` 即注入成功

## 📄 License

[MIT](LICENSE)
