# Mission Control: thiết kế

Trạng thái: chờ duyệt. Mockup giao diện đã duyệt ngày 2026-12-26.

## Mục đích

Một pane cạnh khung chat, nhìn vào là biết session đang làm gì: skill nào, step mấy, workflow tới phase nào, agent nào đang kẹt, đang đụng vào repo nào.

- **Có:** 7 tab (Overview, Workspace, History, Skills, Workflow, Agents, Rules) và một dòng tóm tắt trên ô nhập khi đóng pane.
- **Không làm:** danh sách permission check (flightdeck đã có); điều khiển hay dừng agent.
- **Coi là hỏng nếu:** làm chậm hoặc đổi kết quả tool call, hoặc hiện tiến độ đoán mà không ghi là đoán.

## Hướng làm

| Hướng | Được | Mất |
| --- | --- | --- |
| **Mod mới `mods/mission-control` (chọn)** | Đúng ý, cùng cấu trúc với các mod trong repo | Tự viết phần theo dõi agent |
| Fork flightdeck | Có sẵn thẻ agent | Phải gộp mỗi lần bản gốc cập nhật; thiếu skill, rule, hook, phase |
| Mở rộng `steps-panel` | Ít code nhất | Biến một mod nhỏ thành mod to, người chỉ cần checklist phải gánh theo |

Ban đầu `steps-panel` giữ nguyên. Sau đó plan chung được gộp vào tab Plan của Mission Control và `steps-panel` bị gỡ (xem "Plan và backlog").

## Dữ liệu lấy từ đâu

| Phần | Nguồn | Giới hạn |
| --- | --- | --- |
| Skill, skill set | `skill.prompt`: tên, nội dung; step đọc từ heading đánh số và checklist | Skill không có cấu trúc thì chỉ hiện tên và thời gian. Skill "planned" lấy từ tên skill được nhắc trong nội dung |
| Step đang chạy | Tool `step` do mod đăng ký, Claude tự gọi | Không có báo cáo thì suy từ tool call và ghi `≈` |
| Workflow | `tool.call` của `Workflow` (đọc `meta.phases` trong script), `agent.spawn` có `workflow.runId` và `agentIndex` | Engine không nói agent thuộc phase nào. File kết quả của run có thông tin này, cần thử xem có đọc được lúc đang chạy không |
| Agent | `agent.spawn`, `turn.step`, `tool.call`, `turn.complete`, ghép theo `agentId` | `$.agent.list()` không gồm agent của workflow |
| Rule | `classic.InstructionsLoaded`: file, lý do nạp, glob | |
| Hook | `classic.*`: đo thời gian `next(e)`, đọc `block`; tên hook từ settings | Chỉ đo được theo event, không tách từng hook |
| Workspace | Đường dẫn trong `tool.call`, gom theo git root; `git worktree list`, `git status` | Chỉ thấy repo đã đụng tới hoặc đã ghim |
| Chat | `$.session.messages()` | Không lưu ra ngoài session |
| Runs, session khác | `$.store`: tên, loại, thời gian; mỗi session ghi heartbeat | Chỉ thấy session có cài mod |

Mọi hook chỉ quan sát và luôn trả nguyên kết quả của `next(e)`. Mod không gọi mạng. `$.store` không giữ prompt hay nội dung file.

### Đổi sau khi chạy thật

Trên máy có managed settings, Claude Code đặt một lớp bảo vệ phía trước và không chuyển `skill.prompt`, `prompt.compose`, `classic.*` cho mod của người dùng. Mod không đăng ký các event đó nữa, và không tìm cách lấy lại dữ liệu bị giữ:

- Skill: nhận biết từ tool call `Skill` hoặc lệnh `/tên`; step đọc từ file `SKILL.md` trên máy. Lời nhắc báo step nằm trong mô tả tool `step`.
- Không có báo cáo step thì hiện `≈ ?/N`, không đoán step.
- Rule: các file `CLAUDE.md` và `.claude/rules` tìm thấy trên đĩa, không có lý do nạp.
- Hook: danh sách đã cấu hình trong settings; không có thời gian chạy hay lần bị chặn.
- Model, effort, context (2026-12-28): mod `context-bar` được gộp vào đây và gỡ bỏ. Model và số token đọc từ `$.session.usage`, nhiều nhất 10 giây một lần trong lúc Claude làm việc. Effort lấy từ từng request (`turn.step`); trước request đầu tiên thì lấy từ settings.
- Phase của agent: đọc `journal.jsonl` của run trong lúc chạy. Đây là file không có tài liệu; thiếu thì ghi `≈`.

## Alerts

| Loại | Điều kiện mặc định |
| --- | --- |
| Permission | Có yêu cầu quyền đang chờ |
| Stalled | 2 phút không có output; 10 phút nếu đang chạy một lệnh shell |
| Retry loop | Cùng tool, cùng lỗi, 3 lần liên tiếp trong một agent |

Các ngưỡng chỉnh trong `/config`. Alert tự mất khi agent chạy tiếp. Mỗi alert chỉ toast một lần.

`Next action` dùng luật cố định, không gọi model: diff trên 300 dòng mà chưa review thì gợi ý `/code-review`.

## Co giãn theo độ rộng

Chọn layout theo `bodyColumns` của pane:

| Độ rộng | Tab | Nội dung |
| --- | --- | --- |
| Từ 72 cột | Đủ tên | Đủ cột; Flow và Sequence vẽ sơ đồ |
| Dưới 72 cột | Số, chỉ tab đang mở có tên; tab có alert thêm `!` | Bỏ cột phụ; alert xuống 2 dòng; phase xếp 2x2; Flow thành cột dọc; Sequence thành danh sách `A → B` |

Nhãn tab và nút không bao giờ xuống dòng. Chữ dài thì cắt bằng `…`. Nội dung cao hơn pane thì cuộn.

## Lệnh

- `/mc`: mở hoặc đóng pane
- `/mc add <path>`, `/mc remove <path>`: ghim hoặc bỏ ghim repo
- Phím `1` đến `7` khi pane đang focus: chuyển tab

## Thứ tự làm

1. Thử hai điểm chưa chắc: phase của agent lúc workflow đang chạy, và hai session cùng ghi `$.store`.
2. Khung pane, tab, co giãn, Overview, dòng tóm tắt.
3. Skills và tool `step`; Agents và Alerts.
4. Workflow: Timeline, Flow, Sequence.
5. Workspace, History, Rules.

Nếu bước 1 không lấy được phase: gán agent theo thứ tự phase trong script và ghi `≈`. Nếu `$.store` không dùng chung được: bỏ phần session khác, giữ Runs.

## Kiểm tra

- Unit test cho phần thuần: đọc step từ skill, gom repo, phát hiện stalled và retry, tính trung bình.
- Test render pane ở 36, 50, 72 và 100 cột: không dòng nào vượt độ rộng, nhãn tab nằm trên một dòng.
- Test mọi hook trả nguyên kết quả của `next(e)`, kể cả khi mod lỗi.
- `claude plugin validate`, `tsc`, rồi chạy thật với một workflow nhỏ.

## Plan và backlog

Tab **Plan** có hai phần:

- **Plan:** các bước Claude tự ghi bằng tool `mcp__mission-control__plan` (chuyển từ `steps-panel`). Overview hiện bản rút gọn, dòng trên ô nhập hiện bước đang làm. Plan của subagent không hiện.
- **Backlog:** đọc từ repo của session, theo thứ tự: thư mục trong `backlog.config.yml`, `backlog/tasks`, `.backlog/tasks` (định dạng [Backlog.md](https://github.com/MrLesk/Backlog.md), không cần cài CLI), rồi checklist `- [ ]` trong `BACKLOG.md` hoặc `TODO.md`.

Mod chỉ đọc backlog. **▶ Start** và **+ Add task** điền sẵn prompt vào ô nhập, người dùng tự gửi. Symlink và thư mục nằm ngoài project bị bỏ qua; đọc tối đa 300 task mới nhất. Backlog được đọc lại khi mở tab và sau khi Claude sửa file hoặc chạy lệnh shell.

## Changes, Branches và Agents (0.9.0)

`changes-panel` và `agents-panel` được gộp vào Mission Control rồi gỡ khỏi repo. Không thêm tab: dock 76 cột chỉ vừa tám tab, nên tab **Workspace** có ba mục **Repos**, **Changes**, **Branches**.

- **Branches:** mở bằng cách bấm tên nhánh ở đầu pane. Con trỏ vào ô lọc luôn (nếu ô nhập đang trống), `Enter` chọn nhánh trùng tên, rồi tới nhánh khớp đầu tiên, không có thì tạo mới. Đổi xong quay về tab trước đó. Git từ chối thì lỗi hiện tại chỗ, kèm tên file. Trong mục này các phím tắt đổi tab bị tắt, vì chữ gõ thuộc về ô lọc.
- **Changes:** đọc lại khi Claude sửa file và mỗi 30 giây khi đang mở. Diff unified do engine vẽ (`Code` với `format: 'diff'`), side by side tự vẽ; diff dài chia trang vì một lần vẽ chỉ chứa 100.000 ký tự. Repo tự khai báo filter trong `.git/config` thì không chạy `git diff`.
- **Lệnh git:** lệnh mod tự chạy để đọc thì tắt hook, fsmonitor và chương trình ngoài. `switch`, `pull --ff-only`, `fetch --prune` là do người dùng bấm nên chạy như họ tự gõ.
- **Review, Commit + push, ▶ Run** gửi prompt ngay. Tên file, tên agent do repo đặt nên được đưa vào dạng chuỗi có ngoặc kép; tên có khoảng trắng hoặc ký tự lạ thì chỉ điền vào ô nhập để người dùng xem trước. `/compact` và các nút của backlog chỉ điền vào ô nhập.
- **Agents:** model lấy từ kết quả `agent.spawn`, sau đó model và effort lấy từ từng `turn.step`.

`branch-bar` và `mr-panel` được gộp tiếp ở 0.10.0:

- **Dòng trên ô nhập** có thêm tên nhánh và nút pull. Mở danh sách nhánh từ đây (pane đang đóng) thì chọn xong pane đóng lại và con trỏ về ô nhập. Pull lỗi thì báo bằng toast. Lệnh `/pull` được giữ; `/branch` thì không, vì Claude Code đã dùng tên đó.
- **MR / PR** (viết lại ở 0.11.0): repo nằm ở đâu thì đọc từ remote của chính nó, bằng lệnh git chạy trong máy. github.com và GitHub Enterprise đọc qua `gh`, GitLab đọc qua API của host đó.
  - Chỉ gọi mạng khi người dùng bấm **Làm mới**: không có timer, mở mục này cũng không gọi. Hai lần đọc cách nhau ít nhất 5 giây. Đọc lỗi thì giữ danh sách cũ.
  - Remote do repo khai, nên token chỉ gửi tới github.com (qua `gh`), tới địa chỉ người dùng tự đặt (`gitlabApiUrl`, `GITLAB_API_URL`), hoặc tới host họ đã bấm **Cho phép**. Không đi theo redirect cũng vì lý do đó.

## MCP (0.12.0)

Tab **Skills** có hai mục **Skills** và **MCP**, cùng lý do với Workspace: dock không đủ chỗ cho tab thứ chín.

- **Server và trạng thái** lấy từ giá trị `servers` của engine, giống `/mcp`, nên tự cập nhật khi server kết nối hay rớt. Lỗi đứng đầu, cần đăng nhập và đang tắt đứng cuối. Mod không tự kết nối hay đăng nhập: nút `/mcp` chỉ điền vào ô nhập.
- **Tool** lấy từ `$.tool.list()`, chỉ đọc khi mục này đang mở, vì có thể tới vài trăm tool. Tool được ghép với server theo tiền tố `mcp__<server>__`; server mà engine không liệt kê (do host cấp) vẫn hiện theo tên trong tiền tố. Server nhiều tool thì chia trang 90 dòng.
- **Số lần gọi** tính từ khi session bắt đầu hoặc `/clear`, gồm cả lần gọi của subagent.

## Code map

Đầu tab **Workspace** là bản đồ của repo vừa được sửa (chưa sửa gì thì repo của session):

- Mỗi khối là một thư mục, mỗi vệt ô là một file, dài theo kích thước. Danh sách lấy từ `git ls-tree HEAD`, tối đa 4000 file; vị trí chỉ đổi khi có commit hoặc file mới.
- Đọc file thì sáng xanh, sửa thì sáng hồng, có vòng lan ra rồi nguội dần trong 45 giây và giữ lại màu nhạt.
- File bị lệnh shell sửa được nhận ra bằng thời gian sửa của các file `git status` liệt kê, nên sửa đổi từ editor cũng hiện. Chỉ có ở repo được đo diff.
- Xem ý tưởng từ live view của Claude Security, không dùng lại code của plugin đó (giấy phép không cho phân phối lại).
