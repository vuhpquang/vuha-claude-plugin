<h1 align="center">vuha-claude-plugin</h1>

<p align="center">
  Mod, agent, skill và hook cho Claude Code, làm để dùng hằng ngày trong terminal.
</p>

<p align="center">
  <a href="#cài-đặt">Cài đặt</a> ·
  <a href="#mission-control">Mission Control</a> ·
  <a href="#các-mod-khác">Các mod khác</a> ·
  <a href="#vuha-toolkit">vuha-toolkit</a> ·
  <a href="#cấu-hình">Cấu hình</a> ·
  <a href="#phát-triển">Phát triển</a>
</p>

![Claude Code với pane Mission Control bên phải: plan, skill và agent đang chạy, context window, file vừa đụng](docs/images/mission-control.png)

<p align="center"><sub>Ảnh chụp từ một dự án mẫu: repo, ticket và pull request trong ảnh đều là dữ liệu giả.</sub></p>

## Có gì

| Plugin | Làm gì |
| --- | --- |
| [`mission-control`](#mission-control) | Pane bên phải cho biết session đang làm gì: plan, diff, nhánh, MR/PR, agent, context window |
| [`image-peek`](#image-peek) | Xem ảnh đã paste ngay trong terminal |
| [`jira-band`](#jira-band-turn-timer-cost-guard) | Ticket Jira của nhánh hiện tại, nằm trên ô nhập |
| [`turn-timer`](#jira-band-turn-timer-cost-guard) | Thời gian và số tool của turn đang chạy |
| [`cost-guard`](#jira-band-turn-timer-cost-guard) | Chi phí session và rate limit, báo khi vượt ngưỡng |
| [`restart`](#restart) | Thoát rồi mở lại đúng session đang chạy |
| [`vuha-toolkit`](#vuha-toolkit) | 3 agent, 4 skill và 2 hook |

## Cài đặt

Gõ trong ô nhập của Claude Code, cần cái nào thì cài cái đó:

```
/plugin install mission-control --marketplace vuhpquang/vuha-claude-plugin
/plugin install image-peek --marketplace vuhpquang/vuha-claude-plugin
/plugin install jira-band --marketplace vuhpquang/vuha-claude-plugin
/plugin install turn-timer --marketplace vuhpquang/vuha-claude-plugin
/plugin install cost-guard --marketplace vuhpquang/vuha-claude-plugin
/plugin install restart --marketplace vuhpquang/vuha-claude-plugin
/plugin install vuha-toolkit --marketplace vuhpquang/vuha-claude-plugin
```

Lần đầu Claude Code hỏi **Add marketplace?**: bấm `y`, rồi chọn scope (Enter để lấy mặc định là user). Mod chạy ngay trong session hiện tại.

<details>
<summary>Cài bằng CLI, cập nhật, gỡ</summary>

```bash
# thêm marketplace một lần, rồi cài từ CLI hoặc duyệt qua /plugin
claude plugin marketplace add vuhpquang/vuha-claude-plugin
claude plugin install mission-control@vuha-claude-plugin

# cập nhật, sau đó gõ /reload-plugins trong session
claude plugin marketplace update vuha-claude-plugin
claude plugin update mission-control@vuha-claude-plugin

# gỡ
claude plugin uninstall mission-control@vuha-claude-plugin
```

</details>

## Mission Control

Pane tự mở khi bắt đầu session nếu terminal rộng từ 144 cột. Gõ `/mc` để mở hoặc đóng.

<table>
  <tr>
    <td width="50%"><img src="docs/images/changes.png" alt="Mục Changes: diff của file chưa commit"><br><b>Changes.</b> File chưa commit và diff, unified hoặc side by side. <b>Review</b> và <b>Commit + push</b> giao việc cho Claude.</td>
    <td width="50%"><img src="docs/images/pull-requests.png" alt="Mục PR: pull request đang mở của repo"><br><b>MR / PR.</b> Các request đang mở của đúng repo này, trên GitHub hoặc GitLab. Chỉ đọc khi bạn bấm <b>Làm mới</b>.</td>
  </tr>
  <tr>
    <td><img src="docs/images/branches.png" alt="Mục Branches: danh sách nhánh local và remote"><br><b>Branches.</b> Bấm tên nhánh ở đầu pane, gõ để lọc, <kbd>Enter</kbd> để đổi hoặc tạo nhánh. Có pull và fetch.</td>
    <td><img src="docs/images/code-map.png" alt="Bản đồ code: file đang đọc và đang sửa sáng lên"><br><b>Code map.</b> File Claude đang đọc, đang sửa sáng lên rồi nguội dần. Trỏ chuột để xem tên file.</td>
  </tr>
  <tr>
    <td><img src="docs/images/agents.png" alt="Tab Agents: ba agent đang chạy"><br><b>Agents.</b> Agent đang chạy bằng model nào, effort nào, tới đâu rồi. <b>▶ Run</b> giao task hiện tại cho một agent có sẵn.</td>
    <td><img src="docs/images/plan.png" alt="Tab Plan: các bước của plan và backlog"><br><b>Plan.</b> Các bước Claude tự ghi, và backlog của repo: <a href="https://github.com/MrLesk/Backlog.md">Backlog.md</a>, <code>BACKLOG.md</code> hoặc <code>TODO.md</code>.</td>
  </tr>
</table>

Các tab còn lại:

- **Overview**: tóm tắt mọi thứ đang chạy, context window chia theo loại, chi phí ước tính, rate limit 5h/7d, mốc auto-compact, gợi ý bước tiếp.
- **History**: các lượt chat, thời gian chạy so với trung bình.
- **Skills**: mọi skill và command dùng được, nhóm theo plugin; skill đang chạy ở step nào. Mục **MCP** liệt kê các MCP server của session: đã kết nối, lỗi hay cần đăng nhập, có những tool nào, đã gọi mấy lần.
- **Workflow**: xem workflow dạng timeline, flow hoặc sequence.
- **Rules**: file rule và hook đã cấu hình.

Pane cảnh báo khi có yêu cầu quyền, agent đứng yên quá 2 phút, một lỗi lặp lại 3 lần, hoặc context đầy 80% (kèm nút `/compact`). Dấu `≈` là số liệu mod suy ra, có thể lệch.

Đóng pane thì vẫn còn một dòng trên ô nhập: nhánh, nút pull, model, việc đang chạy và % context.

![Dòng trên ô nhập khi đóng pane, bên dưới là ticket Jira](docs/images/band.png)

| Phím, lệnh | Tác dụng |
| --- | --- |
| `/mc` | Mở, đóng pane |
| `/mc changes`, `/mc branches`, `/mc mr`, `/mc mcp`, `/mc <tab>` | Mở thẳng mục đó |
| `/mc add <path>` | Ghim thêm repo để đo cả diff |
| `/pull` | `git pull --ff-only` |
| `1` – `8`, hoặc `O P W H S F A R` | Đổi tab khi con trỏ đang ở pane |
| `Esc` | Về ô nhập |

Terminal hẹp thì pane chuyển lên trên ô nhập và thu còn 5 dòng; bấm một tab để mở rộng, **▴ Thu gọn** để thu lại.

### MR và PR lấy từ đâu

Mission Control đọc remote của repo đang mở để biết repo nằm ở đâu:

| Remote | Cách đọc | Cần có |
| --- | --- | --- |
| github.com | Qua lệnh `gh`, dùng đăng nhập sẵn có của `gh` | `gh auth login` |
| GitLab, kể cả self-host | Qua API của host trong remote | `GITLAB_PERSONAL_ACCESS_TOKEN` (scope `read_api`) |
| GitHub Enterprise (`github.…`, `*.ghe.com`) | Qua `gh` | `gh auth login --hostname <host>` |

Host khác được xem là GitLab. Bitbucket chưa đọc được.

- **Không bao giờ tự gọi.** Mở pane, mở mục MR hay để đó cả ngày đều không gửi request nào. Mỗi lần bấm **↻ Làm mới** là một lần đọc, và hai lần đọc cách nhau ít nhất 5 giây.
- **Hỏi trước khi gửi token.** Với host lạ, bạn phải bấm **Cho phép** một lần. Một repo clone về vì vậy không thể tự khai remote để lấy token của bạn.

## Các mod khác

### image-peek

![Hai ảnh đã paste hiện thumbnail trên ô nhập, ảnh đầu mở lớn ở pane bên phải](docs/images/image-peek.png)

Ảnh paste vào ô nhập hiện thumbnail ngay phía trên khi đang soạn, và dưới mỗi tin nhắn đã gửi. Bấm `⤢ #N` để mở lớn ở pane bên phải (`h`/`l` xem ảnh trước/sau, `q` đóng). `/image-peek` ẩn hoặc hiện, `/image-peek open` mở pane.

Cần terminal vẽ được ảnh: Ghostty, kitty, iTerm2 3.5 trở lên. Chỉ đọc PNG.

### jira-band, turn-timer, cost-guard

| Mod | Hiện gì |
| --- | --- |
| [`jira-band`](mods/jira-band) | Lấy mã ticket từ tên nhánh (`feature/ABC-123-…`), hiện trạng thái, tiêu đề, assignee trên ô nhập. Bấm mã để mở ticket. `/jira-band` bật, tắt. |
| [`turn-timer`](mods/turn-timer) | `⏱ 1m15s · 8 tools` trên status line khi Claude làm việc, `✓ …` khi xong. Toast khi một turn dài hơn 2 phút. |
| [`cost-guard`](mods/cost-guard) | `💸 $1.23 · 5h 42% · 7d 12%` trên status line. Toast một lần khi vượt ngưỡng. Dùng chung với `mission-control` thì đặt `showStatus: false` cho khỏi trùng. |

### restart

`/restart` thoát Claude Code rồi mở lại đúng session đang chạy trong cùng tab terminal, kèm `--dangerously-skip-permissions`. Muốn vẫn được hỏi quyền thì dùng `/restart safe`.

Trước lần dùng đầu tiên, chạy `/restart setup` rồi mở tab mới: lệnh này cài một hàm `claude` vào zsh. Hàm chạy được với mọi alias gọi `claude` và giữ `CLAUDE_CONFIG_DIR`.

## vuha-toolkit

**Agent**

| Tên | Làm gì |
| --- | --- |
| `jira-ops` | Thao tác Jira hàng loạt (chuyển, clone, sửa description/point, liệt kê) qua `fs-mobile-mcp`, trả về bảng gọn thay vì JSON. Việc cần quyết định như chia sub-task, chọn story cha thì chỉ đưa bản nháp. |
| `lib-consumer-impact` | Chỉ đọc. Một thay đổi ở fs-kits, miniapp-platform, frontend-kits ảnh hưởng mini-app nào, dòng nào, có breaking không, cần sửa gì. |
| `miniapp-web` | Chạy mini-app trên web bằng simulator `@fs-frontend-kits/web-sim-ui`, mở bằng Playwright, chụp màn hình, đọc console và API log, tìm nguyên nhân lỗi. |

**Skill**

| Lệnh | Làm gì |
| --- | --- |
| `/standup [YYYY-MM-DD]` | Báo cáo daily từ commit (mọi repo trong `~/Work/Repos`), MR GitLab và ticket Jira của ngày làm việc trước. |
| `/release-notes [from] [to]` | Gom commit từ tag gần nhất thành release note: tính năng, sửa lỗi, breaking, nội bộ. |
| `/devlog [YYYY-MM-DD \| install \| uninstall]` | Viết dev log trong ngày vào Obsidian từ commit và các phiên Claude Code. `install` đặt lịch chạy 09:00 và 17:30. |
| `/download-music <bài / album / link>` | Tải nhạc từ YouTube (`yt-dlp`) hoặc Soulseek (MCP `soulseek`), chọn bản đúng version và chất lượng thật, xong thì đưa link mở thư mục. |

<details>
<summary>Chi tiết <code>/devlog</code> và <code>/download-music</code></summary>

**`/devlog`** ghi vào `Dev Logs/<năm>/<tháng>/<ngày>.md`: Summary, điểm nhấn, theo project (commit gấp gọn trong callout), review/điều tra, việc còn dở. Kèm `Dev Logs.base` để xem dạng bảng.

- `install` cài launchd `com.vuha.devlog`, chạy với `nice 10` và bỏ qua khi pin dưới 20%.
- Chỉ gọi Claude cho ngày có commit hoặc prompt mới. Buổi sáng chốt lại hôm qua, viết bù ngày bị lỡ trong 7 ngày.
- Commit tính theo ngày viết (author date), nên rebase hôm sau không bị ghi lặp.
- Xong thì báo bằng thông báo macOS. Log: `~/Library/Logs/vuha-devlog.log`.

**`/download-music`** hỏi nguồn trước:

- YouTube: hỏi link nếu chưa có, tải audio m4a vào `~/Music/YouTube`.
- Soulseek: tìm qua slskd, ưu tiên lossless thật, rồi MP3 320, tránh bản rip YouTube đội lốt FLAC, chọn peer còn slot trống.

</details>

**Hook**

| Khi nào | Làm gì |
| --- | --- |
| Sau `Edit`, `Write` | Chạy `prettier --write` và `eslint --fix` trên file vừa sửa, chỉ trong đường dẫn khớp `VUHA_LINT_PATHS`. Lỗi eslint không tự sửa được thì trả về cho Claude sửa tiếp. |
| Xong một turn từ 30 giây | Gửi thông báo macOS có âm thanh. |

## Cấu hình

Token đọc từ biến môi trường, không lưu trong settings:

```bash
# ~/.zshrc
export GITLAB_PERSONAL_ACCESS_TOKEN="glpat-..."   # mission-control, /standup (scope read_api)
export GITLAB_API_URL="https://gitlab.example.com/api/v4"   # /standup
export JIRA_URL="https://jira.example.com"        # jira-band, /standup
export JIRA_API_TOKEN="..."                       # Jira Server/DC: personal access token
```

`mission-control` tự biết địa chỉ GitLab từ remote. Host nào trùng với `GITLAB_API_URL` thì không cần bấm **Cho phép**.

Các lựa chọn khác nằm trong `/config` (dòng của plugin), hoặc `~/.claude/settings.json`:

```json
{
  "pluginConfigs": {
    "mission-control": { "options": { "openOnStart": true, "motion": true, "contextPercent": 80 } },
    "jira-band": { "options": { "jiraUrl": "https://jira.example.com", "jiraUser": "" } },
    "cost-guard": { "options": { "costWarnUsd": 5, "rateWarnPercent": 80, "showStatus": false } },
    "turn-timer": { "options": { "longTurnSeconds": 120 } }
  }
}
```

- `mission-control` còn cho đổi ngưỡng cảnh báo và prompt của hai nút **Review**, **Commit + push**. GitLab có API ở đường dẫn khác `/api/v4` thì đặt `gitlabApiUrl`.
- Jira Cloud: đặt `jiraUser` là email để dùng basic auth. Để trống thì token gửi dạng Bearer, dành cho Jira Server/DC.
- GitLab, Jira nội bộ cần VPN. Không kết nối được thì pane hoặc band hiện lỗi.

<details>
<summary>Biến môi trường của <code>vuha-toolkit</code></summary>

| Biến | Mặc định | Dùng cho |
| --- | --- | --- |
| `VUHA_LINT_PATHS` | `/Work/Repos/momo/(mini-app\|library)/` | regex (ERE) đường dẫn được lint khi sửa file |
| `VUHA_NOTIFY_MIN_SECONDS` | `30` | turn ngắn hơn số giây này thì không thông báo |
| `VUHA_STANDUP_ROOTS` | `~/Work/Repos` | các thư mục (ngăn cách bằng `:`) tìm git repo cho `/standup` |
| `VUHA_STANDUP_AUTHORS` | email trong git config | thêm pattern author, ngăn cách bằng `\|` |
| `VUHA_DEVLOG_DIR` | `~/Library/CloudStorage/OneDrive-Personal/obsidian-notes/Dev Logs` | thư mục Obsidian chứa dev log |
| `VUHA_DEVLOG_CATCHUP_DAYS` | `7` | số ngày nhìn lại để viết bù |
| `VUHA_DEVLOG_CLAUDE_CONFIG` | `~/.claude-work` | config dir Claude dùng khi chạy theo lịch |

Hook lint dùng `prettier` và `eslint` trong `node_modules/.bin` của dự án (thư mục gần nhất tính từ file), không cài gì thêm.

</details>

## Phát triển

```bash
claude plugin validate .                      # marketplace
claude plugin validate mods/mission-control   # manifest và hooks module, như engine sẽ đọc
claude plugin test mods/mission-control       # *.test.ts

# chạy thử từ thư mục: chỉ session này, sửa file là tự hot-reload
claude --plugin-dir ./mods/mission-control --plugin-dir ./plugins/vuha-toolkit
```

Muốn dùng hằng ngày từ bản đang sửa thì thêm cả repo làm marketplace local. Sửa xong chạy `/reload-plugins`, không cần cài lại:

```bash
claude plugin marketplace add .
claude plugin install mission-control@vuha-claude-plugin
```

<details>
<summary>Cấu trúc repo</summary>

```
.claude-plugin/marketplace.json     # danh sách plugin trong repo (repo này là marketplace)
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
docs/images/                        # ảnh trong README
```

</details>

<details>
<summary>Lưu ý khi viết mod, thêm plugin mới</summary>

- Hàm nào nhận `$` phải khai báo ở top-level của file, vì validator theo dõi các lời gọi `$`.
- Mỗi band trên ô nhập nên `await next(e)` rồi đặt kết quả bên dưới phần của mình, để band khác vẫn hiện được.
- Type-check: load mod một lần để engine sinh `.claude-plugin/types/` (đã gitignore), rồi chạy `npx tsc -p mods/mission-control`.

Thêm plugin:

1. Tạo thư mục trong `mods/` hoặc `plugins/` theo cấu trúc trên.
2. Thêm một entry vào `.claude-plugin/marketplace.json` (`name` trùng với `plugin.json`, `source` là đường dẫn tương đối).
3. Chạy `claude plugin validate .`, rồi push.
4. Ra bản mới thì tăng `version` trong `plugin.json` để người dùng nhận được qua `claude plugin update`.

</details>

> Mod (function hooks) là API early access, có thể thay đổi giữa các bản Claude Code.

## Giấy phép

[MIT](LICENSE) © 2026 Vu Ha
