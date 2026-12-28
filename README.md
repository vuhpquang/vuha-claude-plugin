# vuha-claude-plugin

Marketplace chứa plugin Claude Code của Vu Ha: **mods** (giao diện và hook viết bằng TypeScript), **subagents**, **skills** và **command hooks**.

## Có gì

### Mods

| Mod | Hiện ở đâu | Làm gì | Lệnh |
| --- | --- | --- | --- |
| [`context-bar`](mods/context-bar) | band trên prompt | Thay statusline: model, thư mục, chi phí, rate limit 5h/7d, thời gian session, và context window chia theo loại (system prompt, tools, MCP tools, agents, memory files, skills, messages, free) có % và mốc auto-compact. Option `showLegend` ẩn dòng chú thích, `showOnStart: false` để mặc định ẩn. | `/context-bar` bật/tắt |
| [`agents-panel`](mods/agents-panel) | pane bên cạnh | Liệt kê subagent trong `.claude/agents`, `~/.claude/agents` và của các plugin (nhóm theo plugin, nhóm trên 5 agent mặc định thu gọn, bấm ▸ để mở), kèm model và mô tả. **▶ run** giao task hiện tại cho agent. | `/agents-panel` mở/đóng |
| [`mr-panel`](mods/mr-panel) | pane bên cạnh | MR GitLab đang mở của bạn và MR đang chờ bạn review: trạng thái (ready, conflict, ci failed, …), số comment. **▶ review** nhờ Claude review MR. Tự refresh mỗi 5 phút. | `/mr-panel` mở/đóng |
| [`branch-bar`](mods/branch-bar) | band + picker | Dòng `⑂ master* ↻ ↓2 ↑1` trên ô nhập, giống thanh trạng thái VS Code. Bấm tên nhánh mở bảng chọn: gõ để lọc, chọn nhánh local hoặc nhánh chỉ có trên remote (tự tạo nhánh tracking), hoặc tạo nhánh mới từ chữ đang gõ; lỗi git (ví dụ thay đổi chưa commit bị đè) hiện ngay trong bảng. Bấm ↻ để `git pull --ff-only`. Tự cập nhật sau mỗi lệnh shell và mỗi lượt. | `/branch` (hoặc `/branch-bar`) · `/pull` |
| [`changes-panel`](mods/changes-panel) | pane bên cạnh | File chưa commit (trạng thái, +/−, nhánh, số commit chưa push), bấm ▸ để xem diff: số dòng cũ/mới, nền màu theo dòng, tô đậm đúng phần chữ đổi, xuống dòng thay vì cắt; **⇆ side-by-side** / **≡ unified** để chuyển kiểu xem. **✦ review** nhờ Claude review thay đổi (cả repo hoặc file đang mở), **⇡ commit + push** nhờ Claude viết message theo convention của repo, commit và push. Tự làm mới khi Claude sửa file. | `/changes-panel` mở/đóng · đổi prompt hai nút trong `/config` |
| [`restart`](mods/restart) | command | `/restart` thoát Claude Code rồi mở lại **đúng session đang chạy** trong cùng tab terminal, kèm `--dangerously-skip-permissions`; `/restart safe` thì giữ hỏi quyền. Cần một hàm `claude` trong zsh (cài bằng `/restart setup`), chạy được với mọi alias gọi `claude` và giữ `CLAUDE_CONFIG_DIR`. | `/restart setup` một lần, rồi mở tab mới |
| [`jira-band`](mods/jira-band) | band trên prompt | Lấy mã Jira từ tên branch (`feature/ABC-123-…`), hiện trạng thái, tiêu đề, assignee; bấm mã để mở ticket. | `/jira-band` bật/tắt |
| [`cost-guard`](mods/cost-guard) | status line | `💸 $1.23 · 5h 42% · 7d 12%`: chi phí session và rate limit. Toast một lần khi vượt ngưỡng. Dùng chung với `context-bar` thì đặt `showStatus: false` để không hiện trùng. | — |
| [`turn-timer`](mods/turn-timer) | status line | `⏱ 1m15s · 8 tools` chạy trong lúc Claude làm việc, `✓ …` khi xong. Toast khi một turn dài hơn 2 phút. | — |
| [`image-peek`](mods/image-peek) | band + pane | Ảnh paste vào ô nhập (`[Image #N]`) hiện thumbnail ngay phía trên prompt khi đang soạn, và dưới mỗi tin nhắn đã gửi. Bấm `⤢ #N` mở ảnh lớn ở pane bên phải (`h`/`l` ảnh trước/sau, `q` đóng). Nút **Hide/Show** thu gọn thumbnail. Cần terminal vẽ được ảnh (Ghostty, kitty, iTerm2 3.5+); chỉ đọc PNG. | `/image-peek` ẩn/hiện · `/image-peek open` |
| [`mission-control`](mods/mission-control) | band + pane | Đầu pane luôn hiện repo, nhánh, thư mục và số dòng đổi. Theo dõi session trong 8 tab: **Overview** (đang chạy gì, plan, repo và file vừa đụng, backlog, chat, thời gian chạy, alert, gợi ý bước tiếp), **Plan** (các bước Claude tự ghi bằng tool `plan`, và backlog của repo: `backlog/tasks` của [Backlog.md](https://github.com/MrLesk/Backlog.md) hoặc checklist trong `BACKLOG.md`, `TODO.md`), **Workspace** (bản đồ code của repo: file đang đọc, đang sửa sáng lên rồi nguội dần, trỏ chuột để xem tên file; các repo, worktree đang đụng tới, session khác), **History** (chat một dòng, bấm để xem đủ; thời gian chạy so với trung bình), **Skills** (mọi skill và command dùng được, nhóm theo plugin, bấm để đọc mô tả; skill đang chạy ở step nào), **Workflow** (Timeline, Flow, Sequence), **Agents** (agent đang chạy và mọi loại agent cài trên máy), **Rules** (file rule, bấm để đọc; hook đã cấu hình). Cảnh báo khi có yêu cầu quyền, agent đứng yên quá 2 phút hoặc lặp cùng một lỗi 3 lần. Phần đang chạy thì chuyển động (tắt bằng `motion: false`). Dấu `≈` là phần mod suy ra. Terminal hẹp thì pane nằm trên prompt, thu còn 4 dòng (repo, plan, việc mới nhất, các tab); bấm một tab để mở rộng, **▴ Thu gọn** để thu lại. | Tự mở khi bắt đầu session (terminal từ 144 cột; tắt bằng `openOnStart: false`) · `/mc` mở/đóng · `1`-`8` hoặc chữ đầu tab (`O P W H S F A R`) đổi tab, `Esc` về ô nhập · `/mc add <path>` ghim repo để đo cả diff (repo khác chỉ hiện nhánh) · ngưỡng trong `/config` |

### `vuha-toolkit` (agents + skills + hooks)

| | Tên | Làm gì |
| --- | --- | --- |
| agent | `vuha-toolkit:jira-ops` | Thao tác Jira hàng loạt (chuyển, clone, sửa description/point, liệt kê) qua `fs-mobile-mcp`, trả về bảng gọn thay vì JSON. Việc cần quyết định (break sub-task, chọn story cha) thì chỉ trả nháp. |
| agent | `vuha-toolkit:lib-consumer-impact` | Chỉ đọc: một thay đổi ở fs-kits / miniapp-platform / frontend-kits ảnh hưởng mini-app nào, dòng nào, có breaking không, cần sửa gì. |
| agent | `vuha-toolkit:miniapp-web` | Chạy mini-app trên web bằng simulator `@fs-frontend-kits/web-sim-ui` (`sim_local` / `yarn sim` / `npm run web` / `npx … local`; gói cũ `lending-web-mf-migration` làm backup), mở bằng Playwright, chụp màn hình, đọc console và API log, chẩn đoán lỗi. |
| skill | `/standup [YYYY-MM-DD]` | Báo cáo daily từ commit (mọi repo trong `~/Work/Repos`), MR GitLab và ticket Jira của ngày làm việc trước. |
| skill | `/release-notes [from] [to]` | Gom commit từ tag gần nhất thành release note (tính năng, sửa lỗi, breaking, nội bộ). |
| skill | `/download-music <bài / album / link>` | Hỏi nguồn **YouTube** hay **Soulseek**. YouTube: hỏi link nếu chưa có, tải audio m4a bằng `yt-dlp` vào `~/Music/YouTube`. Soulseek: tìm qua MCP `soulseek` (slskd), chọn đúng version và chất lượng thật (lossless thật > MP3 320 > YouTube rip đội lốt FLAC, peer còn slot trống), tải và chờ xong. Xong thì đưa link bấm được mở thư mục trong Finder. |
| skill | `/devlog [YYYY-MM-DD \| install \| uninstall]` | Viết dev log trong ngày vào Obsidian (`Dev Logs/<năm>/<tháng>/<ngày>.md`) từ commit và các phiên Claude Code: Summary (các bullet ngắn, hiện cả trong bảng `Dev Logs.base`), điểm nhấn, theo project (commit gấp gọn trong callout), review/điều tra, việc còn dở. Kèm `Dev Logs.base` để xem dạng bảng. `install` cài launchd `com.vuha.devlog` chạy 09:00 và 17:30 với `nice 10`: chỉ gọi Claude cho ngày có commit/prompt mới, viết bù ngày bị lỡ (7 ngày), buổi sáng chốt lại hôm qua, bỏ qua khi pin dưới 20%, xong thì báo thông báo macOS (log: `~/Library/Logs/vuha-devlog.log`). Commit tính theo ngày viết (author date), rebase hôm sau không bị ghi lặp. |
| hook | PostToolUse `Edit\|Write` | Chạy `prettier --write` và `eslint --fix` trên file vừa sửa, **chỉ trong dự án prod** (đường dẫn khớp `/Work/Repos/momo/(mini-app\|library)/`). Lỗi eslint không tự sửa được thì trả về cho Claude sửa tiếp. |
| hook | UserPromptSubmit + Stop | Gửi thông báo macOS (có âm thanh) khi Claude làm xong một turn dài từ 30 giây trở lên. |

## Cài đặt

Gõ trong prompt của Claude Code (terminal). Cài cái nào thì gõ dòng đó:

```
/plugin install context-bar --marketplace vuhpquang/vuha-claude-plugin
/plugin install agents-panel --marketplace vuhpquang/vuha-claude-plugin
/plugin install mr-panel --marketplace vuhpquang/vuha-claude-plugin
/plugin install branch-bar --marketplace vuhpquang/vuha-claude-plugin
/plugin install changes-panel --marketplace vuhpquang/vuha-claude-plugin
/plugin install restart --marketplace vuhpquang/vuha-claude-plugin
/plugin install jira-band --marketplace vuhpquang/vuha-claude-plugin
/plugin install cost-guard --marketplace vuhpquang/vuha-claude-plugin
/plugin install turn-timer --marketplace vuhpquang/vuha-claude-plugin
/plugin install image-peek --marketplace vuhpquang/vuha-claude-plugin
/plugin install mission-control --marketplace vuhpquang/vuha-claude-plugin
/plugin install vuha-toolkit --marketplace vuhpquang/vuha-claude-plugin
```

Lần đầu Claude Code hỏi **Add marketplace?** (`github:vuhpquang/vuha-claude-plugin`): bấm `y`, rồi chọn scope (user là mặc định, nhấn Enter). Mod chạy ngay trong session hiện tại.

`vuhpquang/vuha-claude-plugin` là cách viết tắt của repo GitHub. Claude Code clone repo về và đọc `.claude-plugin/marketplace.json` ở thư mục gốc để biết repo có plugin nào và mỗi plugin nằm ở đâu.

Cách khác là thêm marketplace một lần, rồi cài từ CLI hoặc duyệt qua `/plugin`:

```bash
claude plugin marketplace add vuhpquang/vuha-claude-plugin
claude plugin install context-bar@vuha-claude-plugin
```

## Cấu hình

### GitLab (`mr-panel`, `/standup`) và Jira (`jira-band`, `/standup`)

Token được đọc từ biến môi trường, không lưu trong settings:

```bash
# ~/.zshrc
export GITLAB_API_URL="https://gitlab.example.com/api/v4"
export GITLAB_PERSONAL_ACCESS_TOKEN="glpat-..."   # scope read_api
export JIRA_URL="https://jira.example.com"
export JIRA_API_TOKEN="..."                       # Jira Server/DC: personal access token (Bearer)
```

Cũng có thể đặt URL qua `/config` (dòng của plugin) hoặc trong `~/.claude/settings.json`:

```json
{
  "pluginConfigs": {
    "mr-panel":  { "options": { "gitlabApiUrl": "https://gitlab.example.com/api/v4" } },
    "jira-band": { "options": { "jiraUrl": "https://jira.example.com", "jiraUser": "" } },
    "context-bar": { "options": { "showLegend": true } },
    "cost-guard": { "options": { "costWarnUsd": 5, "rateWarnPercent": 80, "showStatus": false } },
    "turn-timer": { "options": { "longTurnSeconds": 120 } }
  }
}
```

Với Jira Cloud, đặt `jiraUser` là email: plugin sẽ dùng basic auth (`email:token`). Để trống thì token được gửi dạng Bearer, dành cho Jira Server/DC.

GitLab/Jira nội bộ cần VPN. Khi không kết nối được, pane hoặc band sẽ hiện lỗi thay vì dữ liệu.

### `vuha-toolkit`

| Biến môi trường | Mặc định | Dùng cho |
| --- | --- | --- |
| `VUHA_LINT_PATHS` | `/Work/Repos/momo/(mini-app\|library)/` | regex (ERE) đường dẫn được lint khi sửa file |
| `VUHA_NOTIFY_MIN_SECONDS` | `30` | turn ngắn hơn số giây này thì không thông báo |
| `VUHA_STANDUP_ROOTS` | `~/Work/Repos` | các thư mục (ngăn cách bằng `:`) tìm git repo cho `/standup` |
| `VUHA_STANDUP_AUTHORS` | email trong git config | thêm pattern author, ngăn cách bằng `\|` |
| `VUHA_DEVLOG_DIR` | `~/Library/CloudStorage/OneDrive-Personal/obsidian-notes/Dev Logs` | thư mục Obsidian chứa dev log |
| `VUHA_DEVLOG_CATCHUP_DAYS` | `7` | số ngày nhìn lại để viết bù |
| `VUHA_DEVLOG_CLAUDE_CONFIG` | `~/.claude-work` | config dir Claude dùng khi chạy theo lịch |

Hook lint dùng `prettier` và `eslint` cài trong `node_modules/.bin` của dự án (thư mục gần nhất tính từ file), không cài gì thêm.

## Cập nhật và gỡ

```bash
claude plugin marketplace update vuha-claude-plugin
claude plugin update context-bar@vuha-claude-plugin   # rồi /reload-plugins trong session
claude plugin uninstall context-bar@vuha-claude-plugin
```

## Cấu trúc repo

```
.claude-plugin/marketplace.json     # danh sách mọi plugin trong repo (repo này = marketplace)
mods/<name>/                        # mod: function hooks (TS/TSX)
  .claude-plugin/plugin.json        # name, version, description, "types", "userConfig"
  hooks/hooks.json                  # { "modules": ["./register.tsx"] }
  hooks/register.tsx                # export const register: Register = (on, options) => { ... }
  types/index.d.ts                  # contract của $.state (nếu mod giữ state)
  tests/*.test.ts                   # chạy bằng `claude plugin test`
plugins/vuha-toolkit/               # plugin thường
  .claude-plugin/plugin.json
  agents/<agent>.md                 # subagents
  skills/<skill>/SKILL.md (+ scripts/)
  hooks/hooks.json                  # command hooks
  hooks/scripts/*.sh
```

## Phát triển

```bash
claude plugin validate .                      # marketplace
claude plugin validate mods/mr-panel          # manifest + hooks module, như engine sẽ đọc
claude plugin test mods/mr-panel              # *.test.ts

# chạy thử từ thư mục (chỉ session này, sửa file là tự hot-reload)
claude --plugin-dir ./mods/mr-panel --plugin-dir ./plugins/vuha-toolkit
```

Hoặc thêm cả repo làm marketplace local. Khi đó plugin đọc thẳng từ thư mục: sửa xong chạy `/reload-plugins`, không cần cài lại:

```bash
claude plugin marketplace add .
claude plugin install mr-panel@vuha-claude-plugin
```

Type-check: sau khi mod được load lần đầu, engine sinh `.claude-plugin/types/` và `tsconfig.json` trong thư mục mod (đã gitignore), rồi chạy `npx tsc -p mods/mr-panel`.

Lưu ý khi viết mod: hàm nào nhận `$` phải khai báo ở top-level của file, vì validator theo dõi các lời gọi `$`. Mỗi band trên prompt nên `await next(e)` rồi đặt kết quả bên dưới tree của mình, để các band khác (`context-bar`, `jira-band`) vẫn hiện được.

### Thêm plugin mới

1. Tạo thư mục trong `mods/` hoặc `plugins/` theo cấu trúc trên.
2. Thêm một entry vào `.claude-plugin/marketplace.json` (`name` trùng với `plugin.json`, `source` là đường dẫn tương đối).
3. `claude plugin validate .`, rồi push.
4. Khi ra bản mới thì tăng `version` trong `plugin.json` để người dùng nhận được qua `claude plugin update`.

> Mods (function hooks) là API early access, có thể thay đổi giữa các bản Claude Code.
