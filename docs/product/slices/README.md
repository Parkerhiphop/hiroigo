# 切片索引

產品規格見 [../spec.md](../spec.md)。切片流程見 [AGENTS.md](../../../AGENTS.md) 與 [write-slice](../../../.agents/skills/write-slice/SKILL.md)。

2026/12/11 redesign 後的實作順序：S3 → S3.5a、S3.5b → S3.5c、S3.5d → R1 → R2 → R3 → S4 之後。理由見 [redesign-2026-12.md](../redesign-2026-12.md)。

已合併的 PR 以 [github.com/Parkerhiphop/hiroigo](https://github.com/Parkerhiphop/hiroigo) 為準。相關但不是切片本身的修正：[#2](https://github.com/Parkerhiphop/hiroigo/pull/2)、[#3](https://github.com/Parkerhiphop/hiroigo/pull/3)（改名拾い語、GitHub Actions 測試後部署）、[#4](https://github.com/Parkerhiphop/hiroigo/pull/4)（部署後補上 Supabase 公開設定）、[#7](https://github.com/Parkerhiphop/hiroigo/pull/7)（修好新增卡片後隱藏表單的例句讓 Playwright 失敗）。

| 切片  | 狀態       | 內容                                                                                                                               | PR                                                   | 切片文件                         |
| ----- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | -------------------------------- |
| S0    | 已完成     | 專案骨架：Next.js、Supabase、登入、RLS、PWA、CI；2026/11/9 改名拾い語，merge 到 main 後自動 migration 並部署                       | 沒有獨立切片 PR；改名與 CI 見 #2、#3                 | [s0.md](s0.md)                   |
| S1    | 已完成     | Card 資料表、手動新增、去重、瀏覽器語音、朗讀頁                                                                                    | [#1](https://github.com/Parkerhiphop/hiroigo/pull/1) | [s1.md](s1.md)                   |
| S1.5  | 已完成     | 雲端 TTS，音檔存進私人 R2，卡片和朗讀可重播                                                                                        | [#6](https://github.com/Parkerhiphop/hiroigo/pull/6) | [s1.5.md](s1.5.md)               |
| S2    | 已完成     | AI 解析：貼上日文、建議卡片、批次收藏                                                                                              | [#5](https://github.com/Parkerhiphop/hiroigo/pull/5) | [s2.md](s2.md)                   |
| S2.5  | 已完成     | 就活題庫、AI 話稿、朗讀紀錄                                                                                                        | [#8](https://github.com/Parkerhiphop/hiroigo/pull/8) | [s2.5.md](s2.5.md)               |
| S2.6  | 已完成     | 朗讀紀錄改善（選填標題、展開編輯、儲存時去重）                                                                                     | [#9](https://github.com/Parkerhiphop/hiroigo/pull/9) | [s2.6.md](s2.6.md)               |
| S3    | 待確認線稿 | FSRS 每日複習（2026/12/3 寫成切片文件與線稿，尚未實作；S3a 線上複習先上線，離線是之後的 S3b；N1 衝刺模式暫不做）                   | —                                                    | [s3.md](s3.md)                   |
| S3.5  | 待確認線稿 | Anki 單字與文法匯入、查詢優先比對、查詢次數徽章（權重不改 FSRS 間隔；拆成 a 分析、b 匯入、c 查詢與權重、d 本機斷詞優先的句子分析） | —                                                    | [anki-import.md](anki-import.md) |
| S3.5d | 待確認線稿 | 本機斷詞優先的句子分析：先對已有單字與文法卡，沒對到或明確要求才呼叫 AI（建議 lindera-wasm 在瀏覽器執行）                          | —                                                    | [anki-import.md](anki-import.md) |
| R1    | 未開始     | 資訊架構收成 5 個分頁（輸入、複習、跟讀、卡片、就活）與萬用輸入（2026/12/11 redesign）                                             | —                                                    | —                                |
| R2    | 未開始     | 跟讀佇列：任何句子加入跟讀、逐句播放、循環、語速                                                                                   | —                                                    | —                                |
| R3    | 未開始     | Obsidian Markdown 筆記匯入（先分析筆記格式）                                                                                       | —                                                    | —                                |
| S4    | 未開始     | 日文怎麼說（文法檢查已併入 S2）                                                                                                    | —                                                    | —                                |
| S5    | 未開始     | 對話模式                                                                                                                           | —                                                    | —                                |
| S6    | 未開始     | 閱讀理解與假名                                                                                                                     | —                                                    | —                                |
| S7    | 未開始     | 選取文字收藏                                                                                                                       | —                                                    | —                                |
| S8    | 未開始     | 就活進階：假名與斷句標記、重音提示、錄音比對（題庫、擬答版本和 AI 修正已移到 S2.5）                                                | —                                                    | —                                |
| S9    | 未開始     | 面接閃卡（依賴 S3）                                                                                                                | —                                                    | —                                |
