# S3.5：Anki 單字與文法匯入、查詢優先比對、查詢權重、本機斷詞分析

狀態：待確認線稿（2026/12/3 寫成，尚未實作）。線稿、驗收條件與開放問題由 Parker review 後才交給寫程式的 agent。

## 編號說明

用 **S3.5**，放在 S3 之後：

- 匯入 Anki 的複習紀錄要寫進 S3 的 `review_state`、`review_log`，所以匯入複習進度那一段必須在 S3 之後。
- 查詢下拉與權重只依賴 S1、S2，但權重要拿來做 S3 佇列的同日排序，所以放在同一個切片。
- 這個切片大，建議拆成四個 PR（見下），而不是一個大 PR。

## 目標

1. 把 Parker 已有的大量 Anki 單字**與文法**（附例句與音檔，各筆記類型欄位格式不一）匯入成拾い語既有的卡片種類：`vocab`、`grammar`、`sentence`（見 `card_type_valid` 與 `src/lib/cards/types.ts` 的 `CARD_TYPES`）。並盡量接續 Anki 的複習進度。
2. 單字查詢時，先在下拉選單列出已有的卡片；真的沒有符合才呼叫 AI（S3.5c）。
3. 貼上句子或文章時，先在本機斷詞，用資料庫裡的單字卡與文法卡比對，立刻顯示結果；只有沒對到的部分，或使用者明確要求時，才呼叫 AI（S3.5d）。AI 解說收藏成卡片後，下次同樣內容會對到卡片，呼叫會隨時間變少。
4. 每次查詢、以及本機比對到的單字與文法，都累積權重（「查 N」徽章）。

### 權重的約定（已與 Parker 說定；介面 2026/12/3 再調過）

權重 = `lookup_count`（被查幾次）＋ `last_looked_up_at`（最後一次什麼時候）。

- 權重**永遠不改變 FSRS 的間隔**，不改 `due`、`stability`、`difficulty`。
- 權重只用在兩件事：
  1. 查詢下拉的排序；
  2. 同一個東京日到期的卡片之間的複習順序（tie-break）。
- 不做「常查但還沒收藏」的提示或批次收藏建議。
- 查詢次數只以小徽章「查 N」顯示在單字或卡片旁邊（下拉項目、卡片列表、S3 複習卡都一樣）。每張卡旁邊不再寫「已查 N 次」這類說明句。數字的意思最多解釋一次，例如頁面一條圖例，或徽章的 tooltip。沒查過的字不顯示徽章。

## 切成四個 PR

| PR                           | 內容                                                                                           | 依賴                                          |
| ---------------------------- | ---------------------------------------------------------------------------------------------- | --------------------------------------------- |
| S3.5a Anki 資料分析          | 只讀檔、不寫入資料庫。產出欄位對應表與分析報告；**單字與文法筆記類型都要對到**                 | 無                                            |
| S3.5b 匯入                   | 匯入腳本、匯入紀錄頁、去重、音檔、複習狀態種入；寫入 `vocab` 與 `grammar`（必要時 `sentence`） | S3.5a 核准、S3                                |
| S3.5c 查詢下拉與權重         | 查詢優先比對、`word_lookup`、「查 N」徽章、佇列同日排序                                        | S1、S2（排序部分需要 S3）                     |
| S3.5d 本機斷詞優先的句子分析 | 本機形態素分析 → 比對已有單字與文法卡 → 沒對到或使用者明確要求才呼叫 AI                        | S3.5c（徽章與計次）；有卡片即可，匯入後更有用 |

順序是 a → b；c 可以和 b 並行；d 依賴 c，可在已有手動收藏的卡片上先做，不必等 Anki 匯入完成。

## 線稿

低保真，範例資料，手機 390px 與桌機 860px 並排，SVG 直接在 GitHub 上看。

| 狀態                        | 線稿                                                                      | 屬於                     |
| --------------------------- | ------------------------------------------------------------------------- | ------------------------ |
| 匯入入口                    | [01-import-entry](anki-import/wireframes/01-import-entry.svg)             | S3.5b（見 Q1，可能省略） |
| 欄位對應確認（含試跑）      | [02-mapping-review](anki-import/wireframes/02-mapping-review.svg)         | S3.5b（見 Q1，可能省略） |
| 匯入進度                    | [03-progress](anki-import/wireframes/03-progress.svg)                     | S3.5b                    |
| 部分失敗                    | [04-partial-errors](anki-import/wireframes/04-partial-errors.svg)         | S3.5b                    |
| 完成摘要                    | [05-done](anki-import/wireframes/05-done.svg)                             | S3.5b                    |
| 查詢下拉：有符合            | [06-lookup-matches](anki-import/wireframes/06-lookup-matches.svg)         | S3.5c                    |
| 查詢：沒有符合 → AI         | [07-lookup-no-match-ai](anki-import/wireframes/07-lookup-no-match-ai.svg) | S3.5c                    |
| 句子分析後的查詢次數徽章    | [08-lookup-count](anki-import/wireframes/08-lookup-count.svg)             | S3.5c                    |
| 本機比對結果（尚未呼叫 AI） | [09-local-matches](anki-import/wireframes/09-local-matches.svg)           | S3.5d                    |
| AI 補上沒對到的部分         | [10-ai-fallback](anki-import/wireframes/10-ai-fallback.svg)               | S3.5d                    |

![匯入欄位對應確認](anki-import/wireframes/02-mapping-review.svg)

![部分失敗](anki-import/wireframes/04-partial-errors.svg)

![查詢下拉有符合](anki-import/wireframes/06-lookup-matches.svg)

![查詢沒有符合改用 AI](anki-import/wireframes/07-lookup-no-match-ai.svg)

![句子分析後的查詢次數徽章](anki-import/wireframes/08-lookup-count.svg)

![本機比對結果](anki-import/wireframes/09-local-matches.svg)

![AI 補上沒對到的部分](anki-import/wireframes/10-ai-fallback.svg)

### 匯入流程的狀態轉換

```mermaid
stateDiagram-v2
  [*] --> Entry: 選擇來源（檔案／Google Drive／本機腳本）
  Entry --> Analyzing: 分析檔案
  Analyzing --> Mapping: 找到筆記類型，產生對應與試跑結果
  Analyzing --> Failed: 檔案無法讀取（格式不支援或損毀）
  Mapping --> Mapping: 調整欄位對應，重新試跑
  Mapping --> Importing: 全部對應已確認，開始匯入
  Importing --> Paused: 暫停或關閉頁面
  Paused --> Importing: 續傳（以 anki_import_note 判斷已完成的筆記）
  Importing --> PartialErrors: 完成，但有失敗項目
  Importing --> Done: 完成，沒有失敗
  PartialErrors --> Importing: 重試失敗項目
  PartialErrors --> Done: 接受剩下的失敗（下載報告）
  Done --> [*]
  Failed --> Entry
```

### 查詢流程的狀態轉換

```mermaid
stateDiagram-v2
  [*] --> Typing: 在解析輸入框打字（單行短字）
  Typing --> Matches: 有符合的卡片
  Typing --> NoMatch: 沒有符合
  Matches --> CardShown: 選一個 → 該字 weight +1，不呼叫 AI
  Matches --> NoMatch: 選「用 AI 解析」
  NoMatch --> Analyzing: 按「用 AI 解析」
  Analyzing --> Result: AI 成功 → 該字 weight +1，附建議卡片
  Analyzing --> Error: AI 失敗 → 不記次數
  [*] --> SentenceSubmit: 貼上句子或文章送出（S3.5d）
  SentenceSubmit --> LocalTokenize: 本機形態素分析
  LocalTokenize --> LocalShown: 對到的單字與文法立刻顯示，來源「卡片」，各 +1
  LocalShown --> AiMisses: 按「用 AI 解析沒對到的部分」
  LocalShown --> AiAll: 按「整句交給 AI」（明確要求）
  AiMisses --> AiResult: 只有沒對到的部分帶「AI」徽章
  AiAll --> AiResult
  AiResult --> Saved: 收藏後，下次同樣內容顯示「卡片」，不再為它呼叫 AI
  Result --> Shown: 單字查詢（S3.5c）旁顯示「查 N」徽章
```

## 範圍

### S3.5a：Anki 資料分析（不寫入資料庫）

見下一節的完整步驟。產出一份分析報告與欄位對應表，放進 repo（`docs/product/slices/anki-import-analysis.md`），Parker 核准後才進入 S3.5b。

### S3.5b：匯入

- 匯入腳本，可在本機或讀 Google Drive 上的檔案執行（見 Q2）。
- 讀取 `.apkg`／`.colpkg`（含新版 zstd 壓縮的 `collection.anki21b` 與舊版）。
- 依核准的欄位對應建立 `vocab` 與 `grammar` 卡片（必要時 `sentence`）；例句放進 `card_context`；音檔上傳 R2 並綁到卡片。文法筆記對應 `card.type = 'grammar'`、`card.pattern`，不要把文法筆記改存成單字。
- 去重：沿用既有規則（見「去重」）。
- 匯入紀錄頁：進度、部分失敗、完成摘要（線稿 03–05）；可暫停、續傳。
- 複習紀錄種入（見「複習紀錄種入」）。
- 重跑同一個檔案不會產生重複資料。

### S3.5c：查詢下拉與權重

- 解析輸入框打字時，先列出已有的卡片（下拉）；選到就直接開啟該卡片，不呼叫 AI。
- 沒有符合時，才顯示「用 AI 解析」鈕。
- 每次查詢累積 `lookup_count`、更新 `last_looked_up_at`：
  - 在下拉選到一個字：該字 +1。
  - 呼叫 AI 解析單字：該字 +1。
  - 解析句子並計次的完整流程見 S3.5d。S3.5d 合併前，貼上句子仍走現有的 AI 解析；合併後改為本機先比對，對到的單字與文法各 +1（同一次送出同一個項目只算一次，助詞等功能詞不計）。
- 下拉排序依權重。每個已查過的單字或卡片旁邊只放小徽章「查 N」，不寫「已查 N 次」，也不顯示最近查詢日。沒查過的不顯示徽章。
- 數字的意思最多解釋一次（頁面一條圖例，或徽章的 tooltip），不要每張卡再寫一句說明。
- 不做「常查但還沒收藏」的提示區塊。
- S3 佇列的同日排序：同一個東京日到期的卡片，權重高的排前面。複習卡同樣只顯示「查 N」徽章。

## 這次不做

- 修改 FSRS 間隔、期望記憶率、卡片難度（權重只做排序與「查 N」顯示）。
- 匯入 Anki 的圖片、影片、LaTeX、牌組階層、標記顏色、暫停／埋藏狀態的完整還原（只回報數量，見 Q6）。
- 把拾い語的資料匯出回 Anki（規格是 Won't）。
- 與 AnkiWeb 或 AnkiConnect 的即時同步。
- 為匯入的單字批次呼叫 AI 補讀音、補意思、補例句（需要先估成本與決定，見 Q4）。
- 離線查詢（查詢仍需要連網）。
- 全文搜尋、Pagefind、JMdict 字典（卡片的 `dict_entry_id` 仍是保留欄位）。
- 「常查但還沒收藏」的提示或批次收藏建議；權重的圖表、重設權重按鈕。

## Anki 資料分析（給實作的 agent 的第一步）

Parker 的 `.apkg` 太大，傳不上聊天，所以**實作前一定要先做這一步**，不能憑猜測寫對應。

### 0. 取得檔案

請 Parker 在 Anki 桌面版：檔案 › 匯出。第一次分析用這組選項：

| 選項                                           | 設定                                                                                       | 為什麼                                                                    |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| 格式                                           | 要分析的牌組用「Anki 牌組套件（.apkg）」；想一次包含全部牌組用「Anki 收藏套件（.colpkg）」 | 兩者的差異見 [Anki 官方匯出說明](https://docs.ankiweb.net/exporting.html) |
| 包含排程資訊（Include Scheduling Information） | **勾選**                                                                                   | 沒勾就不會帶複習紀錄；官方說明沒勾時會移除整個排程資訊                    |
| 包含媒體（Include Media）                      | **不勾**                                                                                   | 大部分容量是音檔；欄位、例句、`[sound:…]` 文字與複習紀錄都還在            |
| 支援舊版 Anki（Support older Anki versions）   | 不勾（新版格式）                                                                           | 新版比較快，但舊版 Anki 讀不了（官方說明）                                |

檔案放到 repo 之外的位置，**不要把 `.apkg` 或 `.colpkg` commit 進 repo**。如果 Parker 不方便傳到 agent 的執行環境，改由他在本機跑分析腳本，只把報告（欄位名稱、數量、少量去識別的範例）貼回來；Google Drive 也可以（Q2）。

### 1. 讀取封包

`.apkg` 是 zip。依 [Anki 的 `import_export.proto`](https://github.com/ankitects/anki/blob/dc2998fb/proto/anki/import_export.proto) 與 [.apkg 格式說明](https://docolin.com/imgajeed/ankipack/explanation/apkg-format)：

- 新版（Anki 2.1.55 之後的匯出）：`meta`（protobuf，版本 3）、`collection.anki21b`（zstd 壓縮的 SQLite，schema 18）、`media`（zstd 壓縮的 protobuf，列出編號對應的檔名、大小、SHA-1）、編號 `0`、`1`、…的媒體檔（各自 zstd 壓縮）。
- 舊版：沒有 `meta`；`collection.anki2`（版本 1）或 `collection.anki21`（版本 2），沒有壓縮，`media` 是 JSON 對照表。
- **陷阱**：Anki 匯出的封包裡會附一個只有一則「請升級 Anki」筆記的假 `collection.anki2`。讀取程式要先看 `meta` 決定用哪個資料庫，不能看到 `collection.anki2` 就當成牌組（同上來源）。
- 需要 zstd 解壓；套件請實作者自行挑選並確認授權與在執行環境可用（本文件不預先指定）。

### 2. 產出盤點報告

用唯讀的方式打開 SQLite，回報（只回報結構與數量；範例筆記每種類型最多 5 筆）：

1. 筆記類型：每個 `notetypes` 的名稱、`fields`（名稱與順序）、`templates` 數、筆記數、卡片數。筆記欄位值在 `notes.flds`，以 `\x1f` 分隔，順序同欄位順序（[schema v18 說明](https://vladvrabie.github.io/genanki2/reference/schema-v18/)）。
2. 每個筆記類型逐欄統計：是否含 `[sound:…]`、`<img`、HTML 標籤、注音寫法（例如 `漢字[かんじ]`）、`{{c1::` 填空、空值比例。
3. 例句在哪個欄位、是否有中文翻譯、有幾個欄位有音檔，以及一張卡上的音檔是「單字」還是「例句」的。
4. `cards`：`type`（0 新、1 學習、2 複習、3 重學）與 `queue`（-1 暫停、-2／-3 埋藏等）的分布；有 FSRS 記憶狀態（`data` JSON 的 `s`、`d`）的卡片數；`due` 的意義（複習佇列是「距 `col.crt` 的天數」）；`reps`、`lapses`。
5. `revlog`：總筆數、日期範圍、`ease`（1–4 為按鈕；0 為手動重排）、`type`（0 學習、1 複習、2 重學、3 filtered、4 手動、5 rescheduled）的分布；有多少張卡有紀錄；有紀錄但卡片已刪除的筆數。
6. `col` 與牌組設定：`crt`、牌組選項是否啟用 FSRS、使用的 FSRS 版本與參數（Anki 的 FSRS 版本要與 `ts-fsrs` 選用的版本一致，見 S3 的 Q5；FSRS-6 的 decay 會存在卡片 `data` 的 `decay`，來源：[Anki 原始碼 `data.rs`](https://github.com/ankitects/anki/blob/57e67f84/rslib/src/storage/card/data.rs)、[genanki2 欄位說明](https://vladvrabie.github.io/genanki2/reference/schema-v18/)）。
7. 媒體：`media` 清單的檔數、副檔名分布、總大小，與 `[sound:…]` 引用但清單裡沒有的檔名（這就是匯入時的「音檔遺失」）。

### 3. 欄位對應表

為每個筆記類型填一張表（實作者依盤點結果填寫；這裡先放格式與規則）：

| Anki 筆記類型 | Anki 欄位    | 對應到                     | 清理規則                                     | 缺值時                                   |
| ------------- | ------------ | -------------------------- | -------------------------------------------- | ---------------------------------------- |
| （填）        | （填）       | `card.lemma`               | 去 HTML、去 `[sound:…]`、去注音括號          | （填）                                   |
| （填）        | （填）       | `card.reading`             | 轉成平假名（沿用 `normalizeReading` 的規則） | 無讀音：見 Q4                            |
| （填）        | （填）       | `card.meaning_zh`          | 去 HTML                                      | （填）                                   |
| （填）        | （填）       | `card_context.snippet`     | 去 HTML、去 `[sound:…]`                      | 沒有例句就不建立 context                 |
| （填）        | （填）       | `card_context.translation` |                                              | 可空                                     |
| （填）        | `[sound:…]`  | 音檔綁定                   | 對照 `media` 清單取得檔案                    | 找不到檔案：標示「音檔遺失」，卡片仍匯入 |
| （填）        | 標籤、牌組名 | `card.tags`（加上 `anki`） |                                              |                                          |

規則：

- 現有卡片種類只有三種，不可新增：`type in ('vocab', 'grammar', 'sentence')`（`supabase/migrations/20261108120000_create_cards.sql` 的 `card_type_valid`，以及 `src/lib/cards/types.ts` 的 `CARD_TYPES`）。
- **單字筆記**對應 `vocab`：`lemma`、`reading`（必填，見下）、`meaning_zh`；例句進 `card_context`。
- **文法筆記**對應 `grammar`：句型寫入 `card.pattern`（最多 500 字，沿用 `canonicalizeGrammarPattern` 做正規化與去重，例如 `〜わけにはいかない` 與其相近寫法共享 key）；意思寫入 `meaning_zh`；例句進 `card_context`。不要把文法筆記改存成 `vocab`。
- `card` 的 `payload` 限制（現有 check）：`vocab` 必須有非空的 `lemma` 與 `reading`；`grammar` 必須有非空的 `pattern`；`lemma` 最多 200 字，`snippet` 最多 4000 字（見 `card_payload_matches_type`、`card_context_snippet_length`、S2／卡片 schema）。
- S3.5a 的盤點報告必須把「單字類」與「文法類」筆記類型分開列表，並各填一張對應表。Parker 的牌組兩種都有，缺一種就不算分析完成。
- 沒辦法對應成這三種之一的筆記類型（例如 Cloze）預設不匯入，列在報告中由 Parker 決定（Q6）。
- 這張表與盤點報告一起 commit 到 `docs/product/slices/anki-import-analysis.md`，**由 Parker 核准後才開始寫匯入程式**。

## 資料與 migration 備註

遵守 `AGENTS.md` 的資料規則：每張表 `user_id`、同一個 migration 開 RLS、只給 `authenticated`、`anon` 無權限、先 `revoke all` 再明確 `grant`。

### `word_lookup`（權重）

| 欄位                                      | 型別                       | 說明                                                                                   |
| ----------------------------------------- | -------------------------- | -------------------------------------------------------------------------------------- |
| `id`                                      | uuid pk                    |                                                                                        |
| `user_id`                                 | uuid                       |                                                                                        |
| `lemma_key`                               | text                       | `normalizeLemma(baseForm)`                                                             |
| `reading_key`                             | text not null default `''` | `normalizeReading(reading)`；不知道讀音時是空字串（Q5）                                |
| `lookup_count`                            | integer not null default 0 | check ≥ 0                                                                              |
| `first_looked_up_at`、`last_looked_up_at` | timestamptz                |                                                                                        |
| `card_id`                                 | uuid null                  | 收藏成卡片後連回去，與 `user_id` 組合外鍵到 `card (id, user_id)`，`on delete set null` |

- 唯一鍵 `(user_id, lemma_key, reading_key)`；索引 `(user_id, lookup_count desc, last_looked_up_at desc)`。
- 寫入用一個 SQL 函式（`security invoker`，所以 RLS 仍然生效）做原子的 `insert … on conflict do update set lookup_count = word_lookup.lookup_count + 1, last_looked_up_at = now()`，避免先讀再寫的競爭。
- 授權：`authenticated` 可 `select, insert, update`；`delete` 先不給。

### 匯入用的表

| 表                 | 用途                                                                                                                      |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| `import_batch`     | `id, user_id, source('anki'), filename, status, mapping jsonb, counts jsonb, started_at, finished_at`；進度與摘要頁讀這張 |
| `import_error`     | `id, user_id, batch_id, anki_note_id, reason, detail`；部分失敗清單與 CSV 下載                                            |
| `anki_import_note` | `user_id, anki_guid, anki_note_id, card_id, batch_id`；唯一鍵 `(user_id, anki_guid)`，讓重跑與續傳可以略過已匯入的筆記    |

這三張表都用同樣的 RLS 與授權；`import_error` 與 `anki_import_note` 對使用者唯讀即可（`select`），寫入由匯入腳本負責（Q2 決定用什麼身分寫入）。

### 音檔

- 現有 `audio_clip`：唯一鍵 `(user_id, text_hash, voice, model)`，`r2_key` 必須以 `{user_id}/` 開頭，文字最多 2000 字，`provider` 沒有列舉限制。現有 R2 鍵是 `{user_id}/{objectHash}.wav`，bucket 是 `hiroigo-audio`，綁定名稱 `AUDIO`。
- Anki 音檔建議：鍵用 `{user_id}/{音檔內容的 sha256}.{副檔名}`（相同檔案只存一份），`audio_clip` 新增一列，`provider = 'anki'`、`model = 'anki-import'`、`voice` 填音檔 sha256（滿足唯一鍵）。
- 需要實作者確認並補上兩件事：
  1. 播放用的 `GET /api/tts/audio/:id` 目前是針對 WAV 設計，要確認回傳的 `Content-Type` 能對應 mp3 等格式（建議存 `content_type`，或由副檔名決定）；
  2. 卡片如何找到自己的 Anki 音檔：現有播放是用「正規化文字 + 聲線 + 模型」找 clip，Anki 音檔的聲線與模型不同，所以需要一個明確連結。建議 `card_context` 新增可空的 `audio_clip_id`（與 `user_id` 組合外鍵），卡片單字本身的音檔也用同樣方式（Q3）。
- 同樣的音檔不重複上傳（先以 sha256 查 R2 或 `audio_clip`）。

### 去重

沿用 `src/lib/cards/dedupe.ts`：`vocab` 的 `dedupe_key` 是 `normalizeLemma(lemma)` 加 `normalizeReading(reading)`（NFKC、去空白、片假名轉平假名）；`card` 有 `(user_id, dedupe_key)` 唯一鍵。

- 匯入的每一筆先算 `dedupeKeyForCard`，再查現有卡片。
- 已存在：不覆蓋卡片，只把例句加成新的 `card_context`、補上音檔連結（現有「合併重複」的行為：加一列 context，不改卡片）；摘要計入「併入」。
- 同一個檔案裡兩筆算出同一個 key：第一筆建立卡片，之後的併入。
- 沒有讀音、算不出 key 的筆：列入 `import_error`。

### 複習狀態種入

已決議（2026/12/3，原 Q8）：**直接用 Anki 的記憶狀態種入 `review_state`，不用 `revlog` 重放來算出排程。**

資料來源與規則（依 Anki 原始碼與欄位說明）：

- 卡片 `data` JSON 有 `s`（stability，天）與 `d`（difficulty）時，直接寫入 `review_state` 的 `stability`、`difficulty`；若有 `decay`（FSRS-6）一併寫入對應欄位（S3 的 `review_state` 若還沒有 `decay` 欄，在這個切片的 migration 補上）。`due` 由 `cards.due`（複習佇列是距 `col.crt` 的天數）換算；`last_review` 優先用 `data.lrt`，沒有時才取最後一筆 `revlog.id`（毫秒時間戳）。
- 沒有 `s`／`d` 的卡（含 Anki 中仍是新卡、`type = 0`）：**不**用 `revlog` 推算狀態，也不建立 `review_state`，之後由 S3 的新卡流程處理。盤點報告要回報有多少張卡沒有記憶狀態。
- `revlog` 仍可匯入為歷史（寫入 `review_log`，只用來之後看紀錄或訓練參數），**不得用來驅動或覆寫排程**。匯入時用穩定的 id（例如以 `anki_import_note` 加上 `revlog.id` 算出的 UUID v5），重跑才不會重複。`ease = 0`（手動重排）以及 `type` 3、4、5（filtered、手動、重排）可略過或只計數。
- 暫停（`queue = -1`）的卡：S3 沒有暫停功能，這次只計數回報，不種入複習狀態（Q6）。

## 驗收條件

### 分析（S3.5a）

- repo 裡有 `docs/product/slices/anki-import-analysis.md`，包含第 2 節要求的全部盤點、每個筆記類型的欄位對應表，以及 Parker 要決定的問題。
- 沒有任何 `.apkg`、`.colpkg`、音檔或個人學習資料被 commit。
- 讀取程式在含有假 `collection.anki2` 的新版封包上，讀到的是 `collection.anki21b`（有測試）。

### 匯入（S3.5b）

- 以試跑（dry-run）列出新增、重複、無法解析的數量，不寫入資料庫。
- 匯入後，Parker 隨機抽查的 20 筆卡片，其單字、讀音、意思、例句與音檔和 Anki 一致。
- 例句出現在卡片的 context；有音檔的卡片可以播放，不呼叫 AI、不計入 TTS 每日字數。
- 重複單字不產生第二張卡片；既有卡片的內容不被覆蓋，只多一筆例句。
- 重跑同一個檔案：新增數為 0，不產生重複卡片、context、`audio_clip`、`review_log`。
- 中途暫停或中斷後續傳，不重複也不漏。
- 部分筆失敗時其餘照常匯入；錯誤頁列出原因與數量，可下載 CSV，可只重試失敗項目。
- 音檔遺失的卡片仍會匯入，並被標示。
- 有 Anki 記憶狀態（`s`／`d`）的卡片，其 `review_state` 的 stability、difficulty、due 與 Anki 一致（`due` 容許換算差，差異需在盤點報告中說明）。沒有記憶狀態的卡不種入排程。若有匯入 `revlog` 當歷史，重跑不重複，且匯入前後的 `due` 不被 `revlog` 改寫。
- 新資料表都有 RLS；別的使用者看不到匯入紀錄、音檔與權重；音檔鍵都以 `{user_id}/` 開頭。
- 沒有任何金鑰（Supabase、Cloudflare、R2）被印出、記錄或 commit。

### 查詢與權重（S3.5c）

- 在解析輸入框輸入單行短字，會列出符合的卡片（比對單字、讀音、意思；輸入片假名也能對到平假名讀音）；沒有符合時顯示「沒有符合的單字」與「用 AI 解析」鈕。
- 在有符合結果時選一個，直接開啟該卡片，**沒有呼叫 AI**（測試以假 AI 提供者斷言呼叫次數為 0）。
- 下拉結果依權重排序。已查過的項目只顯示小徽章「查 N」，不寫「已查 N 次」，也不顯示最近查詢日；沒查過的不顯示徽章。選到的字 `lookup_count` +1。
- 卡片列表與 S3 複習卡（正面或背面）同樣只在旁邊顯示「查 N」，每張卡旁邊沒有說明句。數字的意思最多在該頁解釋一次（圖例或 tooltip）。
- 畫面沒有「常查但還沒收藏」區塊，也沒有依查詢次數自動提示收藏。
- AI 解析單字成功後該字 +1；AI 失敗不 +1。
- 解析句子後，結果中的每個非功能詞各 +1，同一次送出同一個字只加一次，徽章數字隨之更新。
- 權重不會改變任何卡片的 `due`、`stability`、`difficulty`（有測試比對前後）。
- 在 S3 的今日佇列中，同一個東京日到期的卡片，權重高的在前；跨日的順序不受影響。
- 日期用東京時間，不顯示「JST」字樣。

## 測試計畫

**Vitest**

- Anki 封包讀取：新版（含假 `collection.anki2`）、舊版 v1、v2；用小型的測試封包（程式產生，不放真實資料）。
- 欄位清理：HTML、`[sound:…]`、注音括號、全形半形、片假名讀音。
- 欄位對應與去重：同檔重複、與既有卡片重複、缺讀音。
- 複習種入：只用 Anki 的 `s`／`d`／`decay`、`due` 與最後複習時間寫入 `review_state`；沒有記憶狀態的不種入排程。若匯入 `revlog` 當歷史，用穩定 id、重跑不重複，且不改寫 `due`。
- 權重排序（下拉與同日佇列）的純函式；「查 N」顯示規則（沒查過不顯示）；功能詞過濾；同一次送出去重。

**pgTAP**

- `word_lookup`、`import_batch`、`import_error`、`anki_import_note`：RLS 隔離、`anon` 無權限、唯一鍵、原子累加函式（兩次呼叫得到 +2）、跨使用者 `card_id` 被擋下。
- `audio_clip` 以 Anki provider 插入時 `r2_key` 必須以 `{user_id}/` 開頭。

**Playwright**

- 匯入紀錄頁：進度、部分失敗、完成摘要（用預先寫入的假 `import_batch` 資料）。
- 查詢：打字出下拉、鍵盤上下與 Enter、選取後不呼叫 AI、沒有符合出現 AI 鈕、句子分析後單字旁出現「查 N」徽章。確認沒有「常查但還沒收藏」區塊。卡片列表與複習卡也只顯示徽章。
- 手機與桌機兩種視窗。

## 資料來源與查證

- Anki 官方匯出說明：<https://docs.ankiweb.net/exporting.html>（`.apkg`、`.colpkg`、包含排程資訊、包含媒體、支援舊版的選項與說明）。
- 封包格式：[`import_export.proto`](https://github.com/ankitects/anki/blob/dc2998fb/proto/anki/import_export.proto)（`PackageMetadata.Version`、`MediaEntries`）、[`.apkg` 格式說明（第三方）](https://docolin.com/imgajeed/ankipack/explanation/apkg-format)（zstd、假 `collection.anki2`、`media` 對照）、[Anki `media.rs`](https://github.com/ankitects/anki/blob/57e67f84/rslib/src/import_export/package/media.rs)（舊版 JSON 對照表）。
- 資料表欄位：[genanki2 的 schema v18 說明（第三方，依 Anki 原始碼整理）](https://vladvrabie.github.io/genanki2/reference/schema-v18/)（`notes.flds` 以 `\x1f` 分隔、`cards.type/queue/due/data`、`revlog.ease/type`）；[Anki `data.rs`](https://github.com/ankitects/anki/blob/57e67f84/rslib/src/storage/card/data.rs)（`data` JSON 的 `s`、`d`、`dr`、`decay`、`lrt`）。
- Anki 的 FSRS：[Anki 牌組選項說明](https://docs.ankiweb.net/deck-options.html)；整合 PR：[ankitects/anki#2654](https://github.com/ankitects/anki/pull/2654)（備註：該 PR 提到 Anki 內部把難度映射成 0–1 顯示，與 `data` 內存的數值尺度是否一致，必須在盤點時用真實資料確認，不要假設）。
- 第三方做法參考：[OuttaSpaceTime/flashcard-mcp](https://github.com/OuttaSpaceTime/flashcard-mcp) 的 `.apkg` 匯入說明（直接用 `s`/`d`、略過 `ease = 0` 的手動重排）。僅作參考，不採用其程式。
- 本 repo：`src/lib/cards/dedupe.ts`、`supabase/migrations/20261108120000_create_cards.sql`、`20261109130000_create_audio_clip.sql`、`docs/tts.md`、`src/lib/read-aloud/split-sentences.ts`、`src/components/analyze/analyze-panel.tsx`。

以上第三方來源為 2026/12/3 閱讀的結果；Anki 的格式可能隨版本改變，盤點時要以 Parker 實際匯出的檔案為準。 形態素分析套件與 Workers 上限的查證見 S3.5d 一節，日期同為 2026/12/3。

## S3.5d：本機斷詞優先的句子分析

狀態：待確認線稿（2026/12/3 補上）。Parker 希望分析先靠資料庫裡已有的單字與文法卡，少叫 AI。

### 目標

貼上句子或一段話之後，先在本機做形態素分析，用已收藏（含 Anki 匯入）的 `vocab` 與 `grammar` 卡片比對，立刻顯示結果。只有沒對到的部分，或使用者明確按「整句交給 AI」時，才呼叫 AI。AI 解說可以收藏成新卡片，之後同樣的內容就會對到「卡片」，呼叫次數會隨收藏增加而減少。

### 線稿

- 本機比對、尚未呼叫 AI：[09-local-matches](anki-import/wireframes/09-local-matches.svg)
- 只對沒對到的部分呼叫 AI，可收藏：[10-ai-fallback](anki-import/wireframes/10-ai-fallback.svg)

來源徽章兩種，與「查 N」並列、用詞固定：

- 「卡片」：對到資料庫裡既有的卡
- 「AI」：這次才由 AI 解說、尚未（或剛）收藏

「查 N」規則與 S3.5c 相同：已查過才顯示，旁邊不再寫說明句；本頁用一條圖例解釋一次。本機比對到的單字與文法，顯示結果時就各記一次。

### 狀態轉換

```mermaid
stateDiagram-v2
  [*] --> Submit: 貼上句子或文章並送出
  Submit --> Tokenize: 本機形態素分析
  Tokenize --> Shown: 比對 vocab lemma 與 grammar pattern
  Shown --> AiMisses: 用 AI 解析沒對到的部分
  Shown --> AiAll: 整句交給 AI（明確要求）
  Shown --> [*]: 使用者不到 AI
  AiMisses --> AiResult: 沒對到的項目標「AI」
  AiAll --> AiResult: 整句解說，已對到的仍保留「卡片」
  AiResult --> Saved: 勾選收藏
  Saved --> ShownLater: 下次同樣內容顯示「卡片」，不再為這些項目呼叫 AI
```

### 範圍

- `/analyze` 在輸入超過單行短字（見 Q7）或含換行、被當成句子／文章送出時，走本機斷詞流程，而不是一送出就呼叫 AI。
- 斷詞在**瀏覽器**執行（見下方建議），辭典另外下載並快取。伺服器仍負責用已登入使用者的卡片做比對（或把卡片清單交給前端比對，實作時擇一，但比對鍵必須沿用 `normalizeLemma`／`normalizeReading`／`canonicalizeGrammarPattern`）。
- 單字比對：token 的字典形（lemma／base form）對 `card.lemma`；若 Q5 決定要比讀音，且分析器有讀音，再對 `card.reading`。
- 文法比對：用已有 `grammar` 卡的 `pattern` 欄，做多詞規則比對（例如 `〜わけにはいかない`）。比對前用既有的 `canonicalizeGrammarPattern`。找不到的句型不要臆造。
- 立刻顯示已對到的項目，徽章為「卡片」＋「查 N」；沒對到的集中列出，並提供「用 AI 解析沒對到的部分」。另提供較不醒目的「整句交給 AI」。
- 已對到的項目，這次不再為它們呼叫 AI（「整句交給 AI」時，解說可以涵蓋整句，但已對到的來源徽章仍是「卡片」，也不重複計費產生建議卡）。
- 呼叫 AI 成功後，新項目徽章為「AI」，可勾選收藏為 `vocab` 或 `grammar`（沿用 S2 的建議卡片與批次收藏）。收藏後寫入卡片表，下次比對就要對得到。
- 對到的單字與文法都要累加 `word_lookup`（文法的計次鍵見資料備註）。

### 這次不做

- 把形態素分析的辭典打進 Worker bundle，或在沒量過大小與啟動時間之前，改到 Workers 上執行。
- 換成 Sudachi／UniDic 或其他辭典（檔案明顯更大，見下方）；S3.5d 以 Lindera + 執行時載入的 IPADIC 為預設，要換辭典需另議並先量大小。
- 離線分析（辭典若已快取，本機斷詞與已快取的卡片清單或許能做，但這次不承諾；查詢與 AI 仍需連網）。
- 為了斷詞去改 S3 的複習排程。

### 形態素分析套件（查證日 2026/12/3）

Cloudflare Workers 限制（[官方 Limits](https://developers.cloudflare.com/workers/platform/limits/)，同日也見 [2026/9/4 變更說明：改為未壓縮 64 MiB](https://developers.cloudflare.com/changelog/post/2026-09-04-increased-worker-size-limit/)）：

| 項目                  | 免費與付費方案                                                        |
| --------------------- | --------------------------------------------------------------------- |
| Worker 大小（未壓縮） | 64 MiB（不再限制 gzip 大小；Wrangler 的 `Total Upload` 才是這個上限） |
| 啟動時間              | 1 秒（逾時會出現 `Script startup exceeded CPU time limit`）           |
| 記憶體                | 128 MB                                                                |
| 單一靜態資產檔        | 25 MiB                                                                |
| 付費方案 CPU 時間     | 預設 30 秒，上限 5 分鐘（免費方案每請求 10 ms，不夠用來載入大型辭典） |

本 repo 部署在 Cloudflare Workers（vinext + wrangler），所以**不能把會讓未壓縮 bundle 超過 64 MiB 的套件或辭典打進 Worker**。啟動須在 1 秒內完成，這個數字沒有在本機量過，不能假設「還沒超過 64 MiB 就一定能啟動」。

比較過的套件（大小一律來自 npm registry 的 `dist.unpackedSize`，2026/12/3 讀取，不推估未公開的數字）：

| 套件                                                                                                                  | 版本（latest） | 授權       | npm `unpackedSize`             | 最後發佈   | 辭典                                                                                                                                  |
| --------------------------------------------------------------------------------------------------------------------- | -------------- | ---------- | ------------------------------ | ---------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| [`lindera-wasm`](https://www.npmjs.com/package/lindera-wasm)                                                          | 7.3.0          | MIT        | 2,414,745 bytes（約 2.30 MiB） | 2026-12-02 | **官方套件不含辭典**，執行時另載（[Lindera WASM 安裝說明](https://lindera.github.io/lindera/lindera-wasm/installation.html)）         |
| [`kuromoji`](https://www.npmjs.com/package/kuromoji)（[takuyaa/kuromoji.js](https://github.com/takuyaa/kuromoji.js)） | 0.1.2          | Apache-2.0 | 41,263,301 bytes               | 2018-03-19 | 辭典在套件的 `dict/*.dat.gz` 內                                                                                                       |
| [`sudachi-wasm333`](https://www.npmjs.com/package/sudachi-wasm333)                                                    | 1.0.4          | Apache-2.0 | 125,331,607 bytes              | 2026-04-14 | 預設帶 Small 辭典；SudachiDict 本身為 Apache-2.0（[WorksApplications/SudachiDict](https://github.com/WorksApplications/SudachiDict)） |

官方 Lindera 文件還寫明：若把辭典**嵌進** WASM，`embed-sudachidict` 約 570 MB、JUMAN 辭典 125 MB、UniDic CWJ／CSJ 各 1.2 GB，「generally impractical for WASM」（[同一份安裝說明](https://lindera.github.io/lindera/lindera-wasm/installation.html)）。這些是嵌入後的官方說明，不是 npm 預設包的大小。IPADIC 嵌入後的準確位元組數，官方這頁沒寫，這裡不估計。

IPADIC（mecab-ipadic 2.7.0）的利用條件不是 Apache：允許使用、重製與散布，但**必須附上 NAIST 著作權聲明與 ICOT「NO WARRANTY」段落**（[mecab-ipadic/COPYING](https://github.com/taku910/mecab/blob/master/mecab-ipadic/COPYING)）。若我們轉發或快取這份辭典，repo 或產品說明要帶上這份通知。

#### 建議

採用 **`lindera-wasm` 7.3.0（或實作當下的最新相容版），在瀏覽器（client component）執行；辭典不打進 Worker bundle，改為第一次使用時下載並快取**（官方範例用 OPFS，也可以用 Cache API，由實作者選）。卡片比對走既有的正規化函式。

理由：

1. 套件本身 2,414,745 bytes，遠低於 Worker 64 MiB 與單一靜態資產 25 MiB；官方設計就是辭典外掛。
2. 專案仍在更新（2026-12-02 發佈），MIT 授權清楚。
3. 在瀏覽器執行，避掉 Worker 1 秒啟動上限，也避掉把大型辭典載入 isolate 卻還沒量過記憶體（128 MB）與 CPU 的風險。免費方案 10 ms CPU 也不夠在 Worker 裡載辭典。
4. `kuromoji` 的 unpacked 大小（41,263,301 bytes）雖然低於 64 MiB，但 2018 年後未再發佈，不建議作為預設。
5. `sudachi-wasm333` 的 unpacked 大小（125,331,607 bytes）已超過 Worker 64 MiB，不能整包打進 Worker。若將來要改用 Sudachi，必須把 WASM 與辭典分開托管並先量檔案大小；這次不做。

實作時一定要量、不能用估計代替的數字：

- 選定的 Lindera GitHub Release 辭典檔（例如 IPADIC zip）實際位元組數。若單一檔超過 25 MiB，不能當 Workers 靜態資產，改放 R2 或拆檔（Q11）。
- 第一次在目標手機上下載與初始化的時間（沒量過，這裡不寫預估秒數）。

實測（2026/12/3，Lindera v7.3.0 release asset `lindera-ipadic-7.3.0.zip`）：zip 為 10,519,912 bytes（低於 25 MiB），所以當 Workers 靜態資產，放在 `public/dictionaries/`，瀏覽器第一次用 OPFS 快取。zip 裡最大的 `dict.words` 解壓後是 32,674,733 bytes，超過 25 MiB，因此不解開放成靜態資產，只在瀏覽器裡解開。NAIST／ICOT 通知在 `public/dictionaries/IPADIC-NOTICE.txt`，解析頁有連結。句子比對目前只用 lemma；讀音比對仍是 Q5，這次不做。手機上的第一次下載時間還沒量。

若有人想改到 Worker 端執行：只有在「辭典不進入 bundle、改從 R2 載入，且量過啟動時間 < 1 秒、記憶體 < 128 MB、付費方案 CPU 足夠」之後才能考慮。這不是 S3.5d 的預設。

### 資料與 migration 備註

- `word_lookup` 要能記錄文法句型的次數。建議加 `kind text not null default 'vocab'`（check 為 `vocab` 或 `grammar`），文法列用 `canonicalizeGrammarPattern(pattern)` 當 `lemma_key`，`reading_key` 為空字串；唯一鍵改為 `(user_id, kind, lemma_key, reading_key)`。既有單字列 `kind = 'vocab'`。同一 migration 補齊 RLS 與授權，做法與現有 `word_lookup` 相同。
- 不為斷詞另開使用者資料表。辭典是靜態檔，不是每使用者一份。
- 收藏 AI 結果時，沿用既有 `dedupeKeyForCard`：已有的卡只加 context，不覆蓋。

### 驗收條件

- 貼上一句含已收藏單字與文法的句子（範例：「試験を諦めるわけにはいかない。」，且字庫裡已有「諦める」「試験」「〜わけにはいかない」），送出後**在沒有呼叫 AI 的情況下**顯示這三張卡，來源徽章為「卡片」，並出現「查 N」（N 為累加後的數字）。測試以假 AI 提供者斷言這次呼叫次數為 0。
- 同一句若含字庫沒有的詞（例如「ぐだぐだ」），該詞出現在「還沒對到」，並有「用 AI 解析沒對到的部分」。按了之後才呼叫 AI；已對到的項目來源仍是「卡片」，不會為它們再產生一張建議卡。
- 「整句交給 AI」會呼叫 AI；已對到的項目仍標「卡片」。
- AI 回傳的新項目標「AI」，勾選收藏後寫入對應的 `vocab` 或 `grammar`。再貼一次相同句子，先前收藏的項目改標「卡片」，且這次若沒有其他未知詞，不會再呼叫 AI。
- 本機比對到的單字與文法，`lookup_count` 各 +1；同一次送出同一項目只加一次；助詞等功能詞不加。徽章規則與 S3.5c 相同。
- 文法比對吃 `card.pattern`（經 `canonicalizeGrammarPattern`），多詞句型（如 `〜わけにはいかない`）能對到，不會被拆成互不相關的單字就漏掉。
- 分析器在支援的瀏覽器初始化失敗時，顯示可重試的錯誤，可改走「整句交給 AI」；不造成未處理的例外。
- 轉發的 IPADIC 辭典附有 NAIST／ICOT 通知。Worker 的未壓縮 bundle（Wrangler `Total Upload`）仍低於 64 MiB，且沒有把辭典打進 bundle。
- `pnpm check`、`pnpm test:e2e` 全綠。

### 測試計畫

**Vitest**

- 用固定句子與一組假卡片，斷詞後的 lemma 對得到 `vocab`，pattern 對得到 `grammar`；功能詞被排除；同一次去重。
- `canonicalizeGrammarPattern` 後，相近寫法對到同一張文法卡。
- 計次：本機對到 +1、AI 失敗不加、收藏後下次走「卡片」路徑。

**Playwright**

- 上述驗收：無 AI 呼叫的本機比對、沒對到再叫 AI、收藏後再貼同一句不再叫 AI、來源徽章「卡片」／「AI」與「查 N」。
- 手機與桌機兩種視窗。

## 開放問題

| #   | 問題                                                                                                                                                                                                                     | 建議                                                                      |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| Q1  | 要不要做網頁端的匯入入口與欄位對應確認（線稿 01、02）？還是用腳本的 dry-run 報表與 `mapping.json` 確認，網頁只做唯讀的匯入紀錄（03–05）？                                                                                | 先做後者，工作量小很多；對應確認用盤點報告的表格                          |
| Q2  | 腳本在哪裡跑、用什麼身分寫入：本機、雲端 agent 還是讀 Google Drive 檔案？寫 Supabase 的身分（service role 或使用者登入）與寫 R2 的方式（`wrangler r2 object put` 或 S3 相容 API）？金鑰只從環境變數讀，絕不印出或 commit | 由 Parker 決定；要避免依賴他的本機時優先考慮雲端 agent 環境，檔案放 Drive |
| Q3  | Anki 音檔綁定方式：`card_context.audio_clip_id`（例句音檔）加卡片本身的音檔欄，是否可以？                                                                                                                                | 可以；單字音檔也用同樣機制                                                |
| Q4  | 沒有讀音的筆記（`vocab` 必須有讀音）：列為失敗、從注音欄位推導，還是用 AI 補（要先估成本，預算是每月 US$100，不可憑空估價）？                                                                                            | 先看盤點的數量再決定；預設列為失敗並下載報告                              |
| Q5  | `word_lookup` 的比對鍵：只用 lemma，還是 lemma + 讀音？句子拆字常拿不到讀音。                                                                                                                                            | 查詢時以 lemma 比對、讀音有則比對；存的時候有讀音就存                     |
| Q6  | Anki 的暫停、埋藏卡片與 Cloze 筆記要不要匯入？                                                                                                                                                                           | 先只計數回報                                                              |
| Q7  | 下拉只在單行短字出現的長度上限（提議 20 字、無換行，數字是提議）                                                                                                                                                         | 以提議值先做，之後依使用感調整                                            |
| Q10 | 要不要匯入「牌組」對應：Anki 牌組是否對應到拾い語的 `deck`，還是全部放預設牌組、牌組名加成標籤？                                                                                                                         | 全部放預設牌組，牌組名轉成標籤                                            |
| Q11 | 本機斷詞的辭典檔要放在哪：若單一檔超過 Workers 靜態資產 25 MiB 上限，改放 R2；辭典版本（IPADIC 或其他）以實測後再定                                                                                                      | 先量 Lindera 官方 Release 的 IPADIC 檔案大小，再決定靜態資產或 R2         |

已決議（2026/12/3）：

- **Q8**：直接用 Anki 的記憶狀態（`s`／`d`／`decay`，以及 `due` 與最後複習時間）種入 `review_state`。不用 `revlog` 重放來算排程。`revlog` 若匯入，只當歷史，不驅動排程。
- 「常查但還沒收藏」不做。查詢次數只以「查 N」徽章顯示，不另設門檻。
- **Q9**：改為本機形態素分析，AI 只作沒對到時的備援（見 S3.5d）。建議採用 `lindera-wasm`，在瀏覽器執行，辭典另外載入，不打進 Worker bundle。
- 句子輸入不再一律呼叫 AI（原 Q7 前半）：貼上句子後先本機比對，只有沒對到的部分或使用者明確要求時才呼叫 AI。
