# S3.5：Anki 單字匯入、查詢優先比對、查詢權重

狀態：待確認線稿（2026/12/3 寫成，尚未實作）。線稿、驗收條件與開放問題由 Parker review 後才交給寫程式的 agent。

## 編號說明

用 **S3.5**，放在 S3 之後：

- 匯入 Anki 的複習紀錄要寫進 S3 的 `review_state`、`review_log`，所以匯入複習進度那一段必須在 S3 之後。
- 查詢下拉與權重只依賴 S1、S2，但權重要拿來做 S3 佇列的同日排序，所以放在同一個切片。
- 這個切片大，建議拆成三個 PR（見下），而不是一個大 PR。

## 目標

1. 把 Parker 已有的大量 Anki 單字（附例句與音檔，各筆記類型欄位格式不一）匯入成拾い語的卡片，並盡量接續 Anki 的複習進度。
2. 查詢時先在下拉選單列出已有的單字；真的沒有符合才呼叫 AI。
3. 每次查詢都累積單字的權重；解析句子時，自動拆出的單字也各累積一次。

### 權重的約定（已與 Parker 說定）

權重 = `lookup_count`（被查幾次）＋ `last_looked_up_at`（最後一次什麼時候）。

- 權重**永遠不改變 FSRS 的間隔**，不改 `due`、`stability`、`difficulty`。
- 權重只用在三件事：
  1. 查詢下拉的排序；
  2. 提示收藏「常查但還沒存成卡片」的單字；
  3. 同一個東京日到期的卡片之間的複習順序（tie-break）。

## 切成三個 PR

| PR                   | 內容                                                                  | 依賴                      |
| -------------------- | --------------------------------------------------------------------- | ------------------------- |
| S3.5a Anki 資料分析  | 只讀檔、不寫入資料庫。產出欄位對應表與分析報告（見「Anki 資料分析」） | 無                        |
| S3.5b 匯入           | 匯入腳本、匯入紀錄頁、去重、音檔、複習紀錄種入                        | S3.5a 核准、S3            |
| S3.5c 查詢下拉與權重 | 查詢優先比對、`word_lookup`、權重徽章、收藏提示、佇列同日排序         | S1、S2（排序部分需要 S3） |

三個 PR 的順序是 a → b；c 可以和 b 並行，也可以先於 b。

## 線稿

低保真，範例資料，手機 390px 與桌機 860px 並排，SVG 直接在 GitHub 上看。

| 狀態                       | 線稿                                                                      | 屬於                     |
| -------------------------- | ------------------------------------------------------------------------- | ------------------------ |
| 匯入入口                   | [01-import-entry](anki-import/wireframes/01-import-entry.svg)             | S3.5b（見 Q1，可能省略） |
| 欄位對應確認（含試跑）     | [02-mapping-review](anki-import/wireframes/02-mapping-review.svg)         | S3.5b（見 Q1，可能省略） |
| 匯入進度                   | [03-progress](anki-import/wireframes/03-progress.svg)                     | S3.5b                    |
| 部分失敗                   | [04-partial-errors](anki-import/wireframes/04-partial-errors.svg)         | S3.5b                    |
| 完成摘要                   | [05-done](anki-import/wireframes/05-done.svg)                             | S3.5b                    |
| 查詢下拉：有符合           | [06-lookup-matches](anki-import/wireframes/06-lookup-matches.svg)         | S3.5c                    |
| 查詢：沒有符合 → AI        | [07-lookup-no-match-ai](anki-import/wireframes/07-lookup-no-match-ai.svg) | S3.5c                    |
| 句子分析後的權重與收藏提示 | [08-weight-and-suggest](anki-import/wireframes/08-weight-and-suggest.svg) | S3.5c                    |

![匯入欄位對應確認](anki-import/wireframes/02-mapping-review.svg)

![部分失敗](anki-import/wireframes/04-partial-errors.svg)

![查詢下拉有符合](anki-import/wireframes/06-lookup-matches.svg)

![查詢沒有符合改用 AI](anki-import/wireframes/07-lookup-no-match-ai.svg)

![句子分析與收藏提示](anki-import/wireframes/08-weight-and-suggest.svg)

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
  [*] --> SentenceSubmit: 貼上句子或文章送出
  SentenceSubmit --> Analyzing: 一律呼叫 AI（現行行為）
  Result --> Suggest: 拆出的單字各 +1，常查未收藏的出現提示
```

## 範圍

### S3.5a：Anki 資料分析（不寫入資料庫）

見下一節的完整步驟。產出一份分析報告與欄位對應表，放進 repo（`docs/product/slices/anki-import-analysis.md`），Parker 核准後才進入 S3.5b。

### S3.5b：匯入

- 匯入腳本，可在本機或讀 Google Drive 上的檔案執行（見 Q2）。
- 讀取 `.apkg`／`.colpkg`（含新版 zstd 壓縮的 `collection.anki21b` 與舊版）。
- 依核准的欄位對應建立 `vocab`（必要時 `sentence`）卡片；例句放進 `card_context`；音檔上傳 R2 並綁到卡片。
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
  - 解析句子：拆出的每個單字各 +1（同一次送出同一個字只算一次，助詞等功能詞不計）。
- 下拉排序依權重；顯示「已查 N 次」徽章與最近查詢日。
- 「常查但還沒收藏」提示：查過 ≥ 3 次且尚未存成卡片的單字（3 是提議值，見 Q7），可勾選批次收藏，沿用 S2 的批次收藏元件。
- S3 佇列的同日排序：同一個東京日到期的卡片，權重高的排前面。

## 這次不做

- 修改 FSRS 間隔、期望記憶率、卡片難度（權重只做排序與提示）。
- 匯入 Anki 的圖片、影片、LaTeX、牌組階層、標記顏色、暫停／埋藏狀態的完整還原（只回報數量，見 Q6）。
- 把拾い語的資料匯出回 Anki（規格是 Won't）。
- 與 AnkiWeb 或 AnkiConnect 的即時同步。
- 為匯入的單字批次呼叫 AI 補讀音、補意思、補例句（需要先估成本與決定，見 Q4）。
- 離線查詢（查詢仍需要連網）。
- 全文搜尋、Pagefind、JMdict 字典（卡片的 `dict_entry_id` 仍是保留欄位）。
- 權重的圖表、重設權重按鈕。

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

- `card` 的 `payload` 限制（現有 check）：`vocab` 必須有非空的 `lemma` 與 `reading`；`lemma` 最多 200 字，`snippet` 最多 4000 字（見 `card_payload_matches_type`、`card_context_snippet_length`、S2 的 schema）。
- 沒辦法對應成 `vocab`、`grammar`、`sentence` 之一的筆記類型（例如 Cloze）預設不匯入，列在報告中由 Parker 決定。
- 這張表與盤點報告一起 commit 到 `docs/product/slices/anki-import-analysis.md`，**由 Parker 核准後才開始寫匯入程式**。

## 資料與 migration 備註

遵守 `AGENTS.md` 的資料規則：每張表 `user_id`、同一個 migration 開 RLS、只給 `authenticated`、`anon` 無權限、先 `revoke all` 再明確 `grant`。

### `word_lookup`（權重）

| 欄位                                      | 型別                       | 說明                                                                                                                                                               |
| ----------------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `id`                                      | uuid pk                    |                                                                                                                                                                    |
| `user_id`                                 | uuid                       |                                                                                                                                                                    |
| `lemma_key`                               | text                       | `normalizeLemma(baseForm)`                                                                                                                                         |
| `reading_key`                             | text not null default `''` | `normalizeReading(reading)`；不知道讀音時是空字串（Q5）                                                                                                            |
| `lookup_count`                            | integer not null default 0 | check ≥ 0                                                                                                                                                          |
| `first_looked_up_at`、`last_looked_up_at` | timestamptz                |                                                                                                                                                                    |
| `card_id`                                 | uuid null                  | 收藏成卡片後連回去，與 `user_id` 組合外鍵到 `card (id, user_id)`，`on delete set null`                                                                             |
| `suggestion`                              | jsonb null                 | 最近一次 AI 解析時的建議卡片內容（`lemma`、`reading`、`meaningZh` 等），讓「常查但還沒收藏」可以不再呼叫 AI 就收藏；大小要設上限（沿用 `source.ai_output` 的做法） |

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

### 複習紀錄種入

資料來源與規則（依 Anki 原始碼與欄位說明）：

- 若卡片 `data` JSON 有 `s`（stability，天）與 `d`（difficulty）：Anki 已經是 FSRS 狀態，可直接作為 `review_state` 的 `stability`、`difficulty`；`due` 由 `cards.due`（複習佇列是距 `col.crt` 的天數）換算；`last_review` 取最後一筆 `revlog.id`（毫秒時間戳）。
- 若沒有 FSRS 狀態但有 `revlog`：依時間順序（`revlog.id`）把 `ease` 1–4 的紀錄丟進同一個 `ts-fsrs` 排程函式重放，算出狀態；`ease = 0`（手動重排）以及 `type` 3、4、5（filtered、手動、重排）不重放，只計數。
- 原始 `revlog` 轉成 `review_log` 時要用穩定的 id（例如以 `anki_import_note` 加上 `revlog.id` 算出的 UUID v5），重跑才不會重複。
- Anki 中是新卡（`type = 0`）：不建立 `review_state`，由 S3 的新卡流程處理。
- 暫停（`queue = -1`）的卡：S3 沒有暫停功能，這次只計數回報，不種入複習狀態（Q6）。
- 哪一條路徑為主（直接用 Anki 的 `s`/`d`，還是重放 `revlog`）等看過盤點報告再決定（Q8）。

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
- 有複習進度的卡片，在 S3 的今日複習中出現的時間與 Anki 一致（容許換算差，差異需在盤點報告中說明）。
- 新資料表都有 RLS；別的使用者看不到匯入紀錄、音檔與權重；音檔鍵都以 `{user_id}/` 開頭。
- 沒有任何金鑰（Supabase、Cloudflare、R2）被印出、記錄或 commit。

### 查詢與權重（S3.5c）

- 在解析輸入框輸入單行短字，會列出符合的卡片（比對單字、讀音、意思；輸入片假名也能對到平假名讀音）；沒有符合時顯示「沒有符合的單字」與「用 AI 解析」鈕。
- 在有符合結果時選一個，直接開啟該卡片，**沒有呼叫 AI**（測試以假 AI 提供者斷言呼叫次數為 0）。
- 下拉結果依權重排序，且顯示「已查 N 次」；選到的字 `lookup_count` +1。
- AI 解析單字成功後該字 +1；AI 失敗不 +1。
- 解析句子後，結果中的每個非功能詞各 +1，同一次送出同一個字只加一次。
- 查過 3 次以上、尚未收藏的字出現在「常查但還沒收藏」，勾選後可批次收藏，收藏後該提示消失。
- 權重不會改變任何卡片的 `due`、`stability`、`difficulty`（有測試比對前後）。
- 在 S3 的今日佇列中，同一個東京日到期的卡片，權重高的在前；跨日的順序不受影響。
- 日期用東京時間，不顯示「JST」字樣。

## 測試計畫

**Vitest**

- Anki 封包讀取：新版（含假 `collection.anki2`）、舊版 v1、v2；用小型的測試封包（程式產生，不放真實資料）。
- 欄位清理：HTML、`[sound:…]`、注音括號、全形半形、片假名讀音。
- 欄位對應與去重：同檔重複、與既有卡片重複、缺讀音。
- 複習種入：直接用 `s`/`d`、重放 `revlog`（排除 `ease = 0`、`type` 3–5）、穩定 id 重跑不重複。
- 權重排序與提示門檻的純函式；功能詞過濾；同一次送出去重。

**pgTAP**

- `word_lookup`、`import_batch`、`import_error`、`anki_import_note`：RLS 隔離、`anon` 無權限、唯一鍵、原子累加函式（兩次呼叫得到 +2）、跨使用者 `card_id` 被擋下。
- `audio_clip` 以 Anki provider 插入時 `r2_key` 必須以 `{user_id}/` 開頭。

**Playwright**

- 匯入紀錄頁：進度、部分失敗、完成摘要（用預先寫入的假 `import_batch` 資料）。
- 查詢：打字出下拉、鍵盤上下與 Enter、選取後不呼叫 AI、沒有符合出現 AI 鈕、句子分析後的徽章與收藏提示。
- 手機與桌機兩種視窗。

## 資料來源與查證

- Anki 官方匯出說明：<https://docs.ankiweb.net/exporting.html>（`.apkg`、`.colpkg`、包含排程資訊、包含媒體、支援舊版的選項與說明）。
- 封包格式：[`import_export.proto`](https://github.com/ankitects/anki/blob/dc2998fb/proto/anki/import_export.proto)（`PackageMetadata.Version`、`MediaEntries`）、[`.apkg` 格式說明（第三方）](https://docolin.com/imgajeed/ankipack/explanation/apkg-format)（zstd、假 `collection.anki2`、`media` 對照）、[Anki `media.rs`](https://github.com/ankitects/anki/blob/57e67f84/rslib/src/import_export/package/media.rs)（舊版 JSON 對照表）。
- 資料表欄位：[genanki2 的 schema v18 說明（第三方，依 Anki 原始碼整理）](https://vladvrabie.github.io/genanki2/reference/schema-v18/)（`notes.flds` 以 `\x1f` 分隔、`cards.type/queue/due/data`、`revlog.ease/type`）；[Anki `data.rs`](https://github.com/ankitects/anki/blob/57e67f84/rslib/src/storage/card/data.rs)（`data` JSON 的 `s`、`d`、`dr`、`decay`、`lrt`）。
- Anki 的 FSRS：[Anki 牌組選項說明](https://docs.ankiweb.net/deck-options.html)；整合 PR：[ankitects/anki#2654](https://github.com/ankitects/anki/pull/2654)（備註：該 PR 提到 Anki 內部把難度映射成 0–1 顯示，與 `data` 內存的數值尺度是否一致，必須在盤點時用真實資料確認，不要假設）。
- 第三方做法參考：[OuttaSpaceTime/flashcard-mcp](https://github.com/OuttaSpaceTime/flashcard-mcp) 的 `.apkg` 匯入說明（直接用 `s`/`d`、略過 `ease = 0` 的手動重排）。僅作參考，不採用其程式。
- 本 repo：`src/lib/cards/dedupe.ts`、`supabase/migrations/20261108120000_create_cards.sql`、`20261109130000_create_audio_clip.sql`、`docs/tts.md`、`src/lib/read-aloud/split-sentences.ts`、`src/components/analyze/analyze-panel.tsx`。

以上第三方來源為 2026/12/3 閱讀的結果；Anki 的格式可能隨版本改變，盤點時要以 Parker 實際匯出的檔案為準。

## 開放問題

| #   | 問題                                                                                                                                                                                                                     | 建議                                                                      |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| Q1  | 要不要做網頁端的匯入入口與欄位對應確認（線稿 01、02）？還是用腳本的 dry-run 報表與 `mapping.json` 確認，網頁只做唯讀的匯入紀錄（03–05）？                                                                                | 先做後者，工作量小很多；對應確認用盤點報告的表格                          |
| Q2  | 腳本在哪裡跑、用什麼身分寫入：本機、雲端 agent 還是讀 Google Drive 檔案？寫 Supabase 的身分（service role 或使用者登入）與寫 R2 的方式（`wrangler r2 object put` 或 S3 相容 API）？金鑰只從環境變數讀，絕不印出或 commit | 由 Parker 決定；要避免依賴他的本機時優先考慮雲端 agent 環境，檔案放 Drive |
| Q3  | Anki 音檔綁定方式：`card_context.audio_clip_id`（例句音檔）加卡片本身的音檔欄，是否可以？                                                                                                                                | 可以；單字音檔也用同樣機制                                                |
| Q4  | 沒有讀音的筆記（`vocab` 必須有讀音）：列為失敗、從注音欄位推導，還是用 AI 補（要先估成本，預算是每月 US$100，不可憑空估價）？                                                                                            | 先看盤點的數量再決定；預設列為失敗並下載報告                              |
| Q5  | `word_lookup` 的比對鍵：只用 lemma，還是 lemma + 讀音？句子拆字常拿不到讀音。                                                                                                                                            | 查詢時以 lemma 比對、讀音有則比對；存的時候有讀音就存                     |
| Q6  | Anki 的暫停、埋藏卡片與 Cloze 筆記要不要匯入？                                                                                                                                                                           | 先只計數回報                                                              |
| Q7  | 「常查未收藏」的門檻（提議 3 次）；句子輸入要不要一律呼叫 AI（現行行為，建議維持）；下拉只在單行短字出現的長度上限（提議 20 字、無換行，數字是提議）                                                                     | 以提議值先做，之後依使用感調整                                            |
| Q8  | 複習種入以 Anki 的 `s`/`d` 為主，還是重放 `revlog` 為主？Anki 使用的 FSRS 版本（參數是否客製）？                                                                                                                         | 看盤點報告：有 `s`/`d` 的直接用；沒有的才重放                             |
| Q9  | 自動拆字：用 AI 回傳的 `words`（不新增套件，只有呼叫 AI 時才有）還是本機的形態素分析套件（可以在不呼叫 AI 時也記次數，但要驗證授權與 Cloudflare Workers 的套件大小、冷啟動，這些我沒有查證）？                           | v1 用 AI 的 `words`，把「抽取單字」包成純函式，之後可換成本機分析         |
| Q10 | 要不要匯入「牌組」對應：Anki 牌組是否對應到拾い語的 `deck`，還是全部放預設牌組、牌組名加成標籤？                                                                                                                         | 全部放預設牌組，牌組名轉成標籤                                            |
