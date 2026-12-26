# Mission Control Implementation Plan

**Goal:** Một mod có pane 7 tab và một dòng tóm tắt, cho biết session đang chạy skill, workflow, agent, rule, hook nào và ở repo nào.

**Architecture:** Event của engine cập nhật các atom trong `$.state`. Các hàm thuần đổi state thành danh sách `Row` đã cắt đúng độ rộng; `register.tsx` chỉ nối event và vẽ `Row`. Nhờ vậy mọi layout test được mà không cần terminal.

**Tech Stack:** TypeScript, function hooks của Claude Code, `claude plugin test`.

**Spec:** `docs/superpowers/specs/2026-12-26-mission-control-design.md`

## Kết quả thử hai điểm chưa chắc

- **Phase của agent: lấy được.** `journal.jsonl` trong `transcriptDir` của run được tạo lúc run bắt đầu và ghi dần: `{type:"started", agentId, label, phase}` rồi `{type:"result", agentId}`. File này không có tài liệu, nên khi thiếu hoặc đổi dạng thì gán theo phase đang chạy và ghi `≈`.
- **`$.store` dùng chung được.** Tài liệu engine: giữ giữa các session, ghi có version dưới lock. Mỗi session ghi một key riêng.

## Global Constraints

- Hook chỉ quan sát, luôn trả nguyên kết quả của `next(e)`. Lỗi của mod không được làm hỏng tool call.
- Không gọi mạng. `$.store` không giữ prompt, đường dẫn file hay nội dung.
- Dưới 72 cột dùng bản gọn. Không `Row` nào rộng hơn pane.
- Tiến độ suy đoán phải có `≈`.
- Mặc định: Stalled 120 giây (lệnh shell 600 giây), Retry loop 3 lần, gợi ý review trên 300 dòng.

## Files

| File | Việc |
| --- | --- |
| `types/index.d.ts` | Kiểu dữ liệu và `PluginState` |
| `hooks/format.ts` | Độ rộng chữ, cắt, thời gian, `line()` |
| `hooks/skills.ts` | `parseSteps`, `mentionedSkills`, `startSkill`, `reportStep` |
| `hooks/workflow.ts` | `parsePhases`, `applyJournal`, `phaseStats` |
| `hooks/agents.ts` | Vòng đời agent, `alertsOf` |
| `hooks/workspace.ts` | `pathsOf`, `touch`, `parseStatus`, `parseShortstat` |
| `hooks/observe.ts` | Đọc hook trong settings, chỗ đặt file rule, chữ người dùng gõ |
| `hooks/runs.ts` | `addRun`, `summarize` |
| `hooks/diagrams.ts` | Timeline, Flow, Sequence |
| `hooks/view.ts` | `paneRows(model, columns)`, `bandRow` |
| `hooks/register.tsx` | Nối event, lệnh, vẽ |

## Tasks

- [x] 1. Phần thuần: format, skills, workflow, agents, workspace, runs, kèm test
- [x] 2. Layout: diagrams, view; test độ rộng ở 36, 50, 72, 100 cột cho mọi tab
- [x] 3. `register.tsx`; test event đi qua nguyên vẹn, tool `step`, `/mc`, phím chuyển tab, alert
- [x] 4. `claude plugin validate`, `tsc`, chạy thật; README, marketplace; push

## Review Focus

- Heading nằm trong code fence của skill không được thành step.
- Tiếng Việt và emoji không làm lệch cột.
- Agent chạy lại sau khi đã xong phải về trạng thái running.
- Repo không phải git, hoặc `git` lỗi: vẫn hiện, không có branch.
- Journal bị cắt giữa dòng khi đang ghi: bỏ dòng cuối, đọc lại lần sau.
