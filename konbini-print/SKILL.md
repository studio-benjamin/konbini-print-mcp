---
name: konbini-print
description: Register a user-selected document at a Japanese convenience store and deliver the official print number, expiry and scanner QR when provided. Supports Seven-Eleven, FamilyMart, Lawson, Ministop, Poplar, Daily Yamazaki and Seicomart. Not for certificate issuance or payment.
---

# コンビニで文書を印刷

1. ファイルと店を特定する。店が未指定なら対応店を提示して選んでもらう。MCPの `list_convenience_stores` と `plan_print_registration` があれば使う。用紙や色の希望は計画に添えるが、サイトの表示で設定の可否を確認する。MCPがなくても[対応表と手順](providers.md)を使える。
2. 通常は正規の登録ページをクライアントのブラウザ機能で操作する。ヘッドレス指定時はシャープ系4チェーンのPDFだけ `register_print_headless` を選択できる（試験機能）。本人が同意した場合だけ `confirmUpload` と `acceptTerms` を設定する。認証や同意を省略・回避しない。ファイルを第三者の印刷事業者へ送る工程なので、本人が選んだ最終ファイルと送信先を確認する。空欄様式と記入済み書類を取り違えない。機密・個人情報が含まれる場合はアップロード前に明示確認。番号を知る人が印刷できるため、番号・QRは依頼者の私的な会話のみに返す。フォルダや複数ファイルを勝手に選ばない。
3. [対応表と手順](providers.md)の提供元別手順で登録して、番号・画面に出た期限・印刷可否を控える。「処理中」を成功扱いしない。CAPTCHA、承認、認証、規約や端末の制限は迂回しない。登録ボタンの結果が不明なら、まず現在の登録画面を確認し、同じファイルを再送しない。
4. 提供元の保存ボタンから**店頭用の公式QR画像**を取得する。番号文字列からQRを作らない。公式画像を添付し、番号と期限・用紙・画面で確認できた料金を短く添える。必要なら `format_print_receipt` に観測値と公式画像を渡す。画像の取り込みに適した機能があればMCPへの再転送は不要。QRが確認できない場合は番号と理由を返す。決済と印刷は店頭で行う。
